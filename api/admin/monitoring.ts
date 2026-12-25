import { database,requireAdmin,sendError,sendMethodNotAllowed } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  await requireAdmin(req);if(req.method!=="GET")return sendMethodNotAllowed(res,["GET"]);
  const sql=database();
  await sql`SELECT hots_finalize_due()`;
  const [attempts,events]=await Promise.all([
   sql`
    SELECT a.id,a.exam_id AS "examId",e.title AS exam,c.code AS "courseCode",a.student_id AS "studentId",
     p.full_name AS name,p.student_number AS "registrationNumber",a.status::text AS status,
     a.started_at AS "startedAt",a.deadline_at AS "deadlineAt",a.last_activity_at AS "lastActivityAt",
     (SELECT count(*)::int FROM attempt_questions aq WHERE aq.attempt_id=a.id) AS total,
     (SELECT count(*)::int FROM attempt_answers aa WHERE aa.attempt_id=a.id) AS answered,
     (SELECT count(*)::int FROM invigilation_events ie WHERE ie.attempt_id=a.id AND ie.event_type='left_page') AS "leftCount",
      (SELECT COALESCE(sum((ie.event_metadata->>'seconds')::numeric),0)::int FROM invigilation_events ie WHERE ie.attempt_id=a.id AND ie.event_type='left_page') AS "leftSeconds",
     EXISTS(SELECT 1 FROM invigilation_events ie WHERE ie.attempt_id=a.id AND ie.event_type='left_page' AND NOT ie.event_metadata ? 'seconds') AS away,
     (SELECT count(*)::int FROM invigilation_events ie WHERE ie.attempt_id=a.id AND ie.severity IN ('warning','critical') AND ie.reviewed_at IS NULL) AS flags,
     (SELECT max(aa.saved_at) FROM attempt_answers aa WHERE aa.attempt_id=a.id) AS "lastSavedAt"
    FROM exam_attempts a JOIN exams e ON e.id=a.exam_id JOIN courses c ON c.id=e.course_id
    JOIN app_users p ON p.auth_user_id=a.student_id
    WHERE a.status IN ('in_progress','submitted','auto_submitted','expired','awaiting_manual_mark','marked','approved','released')
    ORDER BY a.started_at DESC LIMIT 1000
   `,
   sql`
    SELECT ie.id,ie.attempt_id AS "attemptId",p.full_name AS candidate,p.student_number AS "registrationNumber",
     ie.event_type AS type,ie.severity,ie.description,ie.occurred_at AS "occurredAt",
     ie.reviewed_at AS "reviewedAt",ie.review_note AS "reviewNote"
    FROM invigilation_events ie JOIN exam_attempts a ON a.id=ie.attempt_id
    JOIN app_users p ON p.auth_user_id=a.student_id
    ORDER BY ie.occurred_at DESC LIMIT 100
   `
  ]);
  const now=Date.now();
  const data=attempts.map((row:any)=>{
   const answered=Number(row.answered),total=Number(row.total),progress=total?Math.round(answered/total*100):0;
   const elapsedSeconds=Math.max(0,Math.floor((now-new Date(row.startedAt).getTime())/1000));
   const lastActivitySeconds=Math.max(0,Math.floor((now-new Date(row.lastActivityAt).getTime())/1000));
   const connection=row.status==="in_progress"&&lastActivitySeconds<=90?"Strong":row.status==="in_progress"&&lastActivitySeconds<=240?"Weak":row.status==="in_progress"?"Offline":"—";
   return {...row,answered,total,progress,elapsedSeconds,lastActivitySeconds,connection,flags:Number(row.flags),status:row.status.replaceAll("_"," ")};
  });
  return res.status(200).json({data,events});
 }catch(error){return sendError(res,error);}
}