import { ApiError,audit,database,numberValue,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const [summary,rows,markingQueue]=await Promise.all([
    sql`
     SELECT count(*) FILTER(WHERE status IN ('awaiting_manual_mark','submitted','auto_submitted') AND EXISTS(
       SELECT 1 FROM attempt_answers aa JOIN questions q ON q.id=aa.question_id
       WHERE aa.attempt_id=exam_attempts.id AND q.question_type IN ('essay','short_answer') AND aa.awarded_marks IS NULL
      ))::int AS "awaitingMarking",
      count(*) FILTER(WHERE status='marked')::int AS "readyForReview",
      count(*) FILTER(WHERE status='released')::int AS "releasedResults",
      COALESCE(avg(percentage) FILTER(WHERE status IN ('marked','approved','released')),0)::numeric(6,2) AS "averagePercentage"
     FROM exam_attempts
    `,
    sql`
     SELECT a.id,p.full_name AS candidate,p.student_number AS "studentId",e.title AS examination,e.pass_score AS "passScore",
      c.title AS "courseName",c.code AS "courseCode",a.raw_score AS "rawScore",a.final_score AS "finalScore",
      a.total_score AS "totalScore",a.percentage,(a.final_score>=e.pass_score) AS passed,a.status::text AS status,rr.status AS "reviewStatus",
      rr.manual_marks AS "manualMarks"
     FROM exam_attempts a JOIN app_users p ON p.auth_user_id=a.student_id
     JOIN exams e ON e.id=a.exam_id JOIN courses c ON c.id=e.course_id
     LEFT JOIN result_reviews rr ON rr.attempt_id=a.id
     WHERE a.status IN ('submitted','auto_submitted','awaiting_manual_mark','marked','approved','released')
     ORDER BY a.submitted_at DESC NULLS LAST LIMIT 1000
    `,
    sql`
     SELECT a.id AS "attemptId",aa.question_id AS "questionId",p.full_name AS candidate,
      p.student_number AS "studentId",e.title AS examination,c.title AS "courseName",c.code AS "courseCode",
      q.prompt,q.question_type::text AS "questionType",aa.response_payload AS response,
      aq.marks_available AS "marksAvailable",aa.marker_feedback AS feedback
     FROM attempt_answers aa
     JOIN exam_attempts a ON a.id=aa.attempt_id
     JOIN attempt_questions aq ON aq.attempt_id=aa.attempt_id AND aq.question_id=aa.question_id
     JOIN questions q ON q.id=aa.question_id
     JOIN app_users p ON p.auth_user_id=a.student_id
     JOIN exams e ON e.id=a.exam_id JOIN courses c ON c.id=e.course_id
     WHERE a.status IN ('submitted','auto_submitted','awaiting_manual_mark')
       AND q.question_type IN ('essay','short_answer') AND aa.awarded_marks IS NULL
     ORDER BY a.submitted_at ASC NULLS LAST
    `
   ]);
   return res.status(200).json({data:{summary:summary[0],rows,markingQueue}});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),action=stringValue(body.action,"Action",24);
   if(action==="mark"){
    const attemptId=stringValue(body.attemptId,"Attempt ID",64),questionId=stringValue(body.questionId,"Question ID",64);
    const marks=numberValue(body.marks,"Awarded marks",0,1000),feedback=typeof body.feedback==="string"?body.feedback.trim().slice(0,2000):null;
    const [target]=await sql`
     SELECT aq.marks_available AS maximum,q.question_type::text AS type,a.status::text AS status
     FROM attempt_questions aq JOIN questions q ON q.id=aq.question_id
     JOIN exam_attempts a ON a.id=aq.attempt_id
     WHERE aq.attempt_id=${attemptId}::uuid AND aq.question_id=${questionId}::uuid
    `;
    if(!target)throw new ApiError(404,"Attempt question not found.");
    if(!["essay","short_answer"].includes(target.type))throw new ApiError(400,"Only written responses can be manually marked.");
    if(!["submitted","auto_submitted","awaiting_manual_mark"].includes(target.status))throw new ApiError(409,"This attempt is not open for marking.");
    if(marks>Number(target.maximum))throw new ApiError(400,"Awarded marks cannot exceed "+target.maximum+".");
    const updated=await sql`
     UPDATE attempt_answers SET awarded_marks=${marks},marked_by=${admin.id}::uuid,marked_at=now(),marker_feedback=${feedback}
     WHERE attempt_id=${attemptId}::uuid AND question_id=${questionId}::uuid RETURNING question_id
    `;
    if(!updated.length)throw new ApiError(404,"The student's response was not found.");
    const [totals]=await sql`
     SELECT COALESCE(sum(aa.awarded_marks),0)::numeric AS raw_score,
      COALESCE(sum(aq.marks_available),0)::numeric AS available_score,
      count(*) FILTER(WHERE q.question_type IN ('essay','short_answer') AND aa.awarded_marks IS NULL)::int AS unmarked,
      max(a.total_score)::numeric AS total_score,max(e.score_mode::text) AS score_mode
     FROM attempt_questions aq JOIN exam_attempts a ON a.id=aq.attempt_id
     JOIN exams e ON e.id=a.exam_id JOIN questions q ON q.id=aq.question_id
     LEFT JOIN attempt_answers aa ON aa.attempt_id=aq.attempt_id AND aa.question_id=aq.question_id
     WHERE aq.attempt_id=${attemptId}::uuid
    `;
    const raw=Number(totals.raw_score||0),available=Number(totals.available_score||0),total=Number(totals.total_score||0);
    const complete=Number(totals.unmarked||0)===0;
    const finalScore=complete?(totals.score_mode==="direct"?raw:available?raw*total/available:0):null;
    const percentage=complete&&total?finalScore!/total*100:null;
    await sql.transaction([
     sql`UPDATE exam_attempts SET raw_score=${raw},final_score=${finalScore},percentage=${percentage},status=${complete?"marked":"awaiting_manual_mark"}::hots_attempt_status,updated_at=now() WHERE id=${attemptId}::uuid`,
     sql`INSERT INTO result_reviews(attempt_id,manual_marks,final_score,status,updated_at)
       VALUES(${attemptId}::uuid,${marks},${finalScore},"awaiting_review",now())
       ON CONFLICT(attempt_id) DO UPDATE SET manual_marks=COALESCE(result_reviews.manual_marks,0)+EXCLUDED.manual_marks,
       final_score=EXCLUDED.final_score,status=CASE WHEN EXCLUDED.final_score IS NULL THEN 'awaiting_review' ELSE 'awaiting_review' END,updated_at=now()`
    ]);
    await audit(admin.id,"result.response_marked","exam_attempt",attemptId,{questionId,marks,complete});
    return res.status(200).json({ok:true,complete,rawScore:raw,finalScore,percentage});
   }
   if(action==="approve"||action==="release"){
    const attemptId=stringValue(body.attemptId,"Attempt ID",64),note=typeof body.note==="string"?body.note.trim().slice(0,2000):null;
    const [attempt]=await sql`SELECT status::text AS status FROM exam_attempts WHERE id=${attemptId}::uuid`;
    if(!attempt)throw new ApiError(404,"Examination attempt not found.");
    if(action==="approve"){
     if(attempt.status!=="marked")throw new ApiError(409,"Only fully marked results can be approved.");
     await sql.transaction([
      sql`UPDATE exam_attempts SET status='approved',updated_at=now() WHERE id=${attemptId}::uuid`,
      sql`UPDATE result_reviews SET status='approved',reviewed_by=${admin.id}::uuid,reviewed_at=now(),review_note=${note},updated_at=now() WHERE attempt_id=${attemptId}::uuid`
     ]);
     await audit(admin.id,"result.approved","exam_attempt",attemptId,{note});
     return res.status(200).json({ok:true,status:"approved"});
    }
    if(attempt.status!=="approved")throw new ApiError(409,"Approve the result before releasing it.");
    await sql`UPDATE exam_attempts SET status='released',updated_at=now() WHERE id=${attemptId}::uuid`;
    await audit(admin.id,"result.released","exam_attempt",attemptId,{});
    return res.status(200).json({ok:true,status:"released"});
   }
   throw new ApiError(400,"Unsupported result action.");
  }
  return sendMethodNotAllowed(res,["GET","PATCH"]);
 }catch(error){return sendError(res,error);}
}
