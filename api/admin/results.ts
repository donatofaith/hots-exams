import { database,requireAdmin,sendError,sendMethodNotAllowed } from "../../server/admin";
export default async function handler(req:any,res:any){
 try{
  await requireAdmin(req);if(req.method!=="GET")return sendMethodNotAllowed(res,["GET"]);
  const sql=database();
  const [summary,rows]=await Promise.all([
   sql`
    SELECT count(*) FILTER(WHERE status IN ('awaiting_manual_mark','submitted','auto_submitted'))::int AS "awaitingMarking",
     count(*) FILTER(WHERE status='marked')::int AS "readyForReview",
     count(*) FILTER(WHERE status='released')::int AS "releasedResults",
     COALESCE(avg(percentage) FILTER(WHERE status IN ('marked','approved','released')),0)::numeric(6,2) AS "averagePercentage"
    FROM exam_attempts
   `,
   sql`
    SELECT a.id,p.full_name AS candidate,p.student_number AS "studentId",e.title AS examination,
     c.code AS "courseCode",a.raw_score AS "rawScore",a.final_score AS "finalScore",
     a.total_score AS "totalScore",a.percentage,a.status::text AS status,rr.status AS "reviewStatus",
     rr.manual_marks AS "manualMarks"
    FROM exam_attempts a JOIN app_users p ON p.auth_user_id=a.student_id
    JOIN exams e ON e.id=a.exam_id JOIN courses c ON c.id=e.course_id
    LEFT JOIN result_reviews rr ON rr.attempt_id=a.id
    WHERE a.status IN ('submitted','auto_submitted','awaiting_manual_mark','marked','approved','released')
    ORDER BY a.submitted_at DESC NULLS LAST LIMIT 1000
   `
  ]);
  return res.status(200).json({data:{summary:summary[0],rows}});
 }catch(error){return sendError(res,error);}
}