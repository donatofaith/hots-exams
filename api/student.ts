import { ApiError,database,numberValue,parseBody,requireAccount,requireStudent,schoolValue,sendError,sendMethodNotAllowed,uuidValue } from "../server/admin.js";

const shuffled=<T,>(items:T[])=>{
 const copy=[...items];
 for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
 return copy;
};
// Keeps only the shapes the exam page sends.
function cleanAnswers(value:unknown){
 if(!Array.isArray(value)||value.length>500)throw new ApiError(400,"Answers are not valid.");
 return value.map((item:any)=>{
  const questionId=uuidValue(item?.questionId,"Question ID"),r=item?.response??{};
  let response:Record<string,unknown>;
  if(Array.isArray(r.optionKeys))response={optionKeys:r.optionKeys.slice(0,10).map((k:unknown)=>String(k).slice(0,8))};
  else if(typeof r.value==="boolean")response={value:r.value};
  else response={text:String(r.text??"").slice(0,20000)};
  return {questionId,response};
 });
}

export default async function handler(req:any,res:any){
 res.setHeader("Cache-Control","no-store");
 try{
  const sql=database();
  if(req.method==="GET"&&req.query?.view==="me"){
   const account=await requireAccount(req);
   return res.status(200).json({data:{role:account.role,name:account.name,school:account.school}});
  }
  const student=await requireStudent(req),me=student.id;

  const saveAnswers=async(attemptId:string,raw:unknown)=>{
   const answers=cleanAnswers(raw);
   if(!answers.length)return 0;
   const rows=await sql`
    WITH mine AS (
     UPDATE exam_attempts SET last_activity_at=now()
     WHERE id=${attemptId}::uuid AND student_id=${me}::uuid AND status='in_progress' AND deadline_at+interval '8 seconds'>now() RETURNING id
    )
    INSERT INTO attempt_answers(attempt_id,question_id,response_payload)
    SELECT mine.id,x."questionId",x.response FROM mine
    CROSS JOIN jsonb_to_recordset(${JSON.stringify(answers)}::jsonb) AS x("questionId" uuid,response jsonb)
    JOIN attempt_questions aq ON aq.attempt_id=mine.id AND aq.question_id=x."questionId"
    ON CONFLICT(attempt_id,question_id) DO UPDATE SET response_payload=EXCLUDED.response_payload,saved_at=now()
    RETURNING question_id`;
   return rows.length;
  };
  const attemptState=async(attemptId:string)=>{
   const [a]=await sql`SELECT id,exam_id,status::text AS status,deadline_at AS deadline FROM exam_attempts WHERE id=${attemptId}::uuid AND student_id=${me}::uuid`;
   if(!a)throw new ApiError(404,"Exam not found.");
   return {open:a.status==="in_progress",deadline:a.deadline,now:new Date().toISOString()};
  };
  // Never includes answer keys or whether an answer is right.
  const attemptPaper=async(attemptId:string)=>{
   const [[a],questions]=await Promise.all([
    sql`SELECT a.id,a.status::text AS status,a.deadline_at AS deadline,e.title,c.title AS course
     FROM exam_attempts a JOIN exams e ON e.id=a.exam_id JOIN courses c ON c.id=e.course_id
     WHERE a.id=${attemptId}::uuid AND a.student_id=${me}::uuid`,
    sql`SELECT aq.question_id AS id,aq.question_snapshot AS question,aa.response_payload AS response
     FROM attempt_questions aq JOIN exam_attempts a ON a.id=aq.attempt_id AND a.student_id=${me}::uuid AND a.status='in_progress'
     LEFT JOIN attempt_answers aa ON aa.attempt_id=aq.attempt_id AND aa.question_id=aq.question_id
     WHERE aq.attempt_id=${attemptId}::uuid ORDER BY aq.position`
   ]);
   if(!a)throw new ApiError(404,"Exam not found.");
   return {id:a.id,open:a.status==="in_progress",title:a.title,course:a.course,deadline:a.deadline,now:new Date().toISOString(),
    questions:questions.map((q:any)=>({id:q.id,...q.question,response:q.response??null}))};
  };

  if(req.method==="GET"){
   // Close this student's own attempt if its time ran out while they were away.
   await sql`SELECT hots_finalize_attempt(id,true) FROM exam_attempts WHERE student_id=${me}::uuid AND status='in_progress' AND deadline_at<now()-interval '10 seconds'`;
   const rows=await sql`
    SELECT e.id,e.title,c.title AS course,e.opens_at AS opens,e.closes_at AS closes,(e.duration_seconds/60)::int AS minutes,
     e.questions_per_attempt AS questions,(e.status IN ('scheduled','published','live') AND e.closes_at>now()) AS available,
     a.id AS "attemptId",a.status::text AS "attemptStatus",a.submitted_at AS "submittedAt",
     CASE WHEN a.status='released' THEN a.final_score END AS score,
     CASE WHEN a.status='released' THEN a.total_score END AS total,
     CASE WHEN a.status='released' THEN e.pass_score END AS "passMark"
    FROM exams e JOIN courses c ON c.id=e.course_id
    LEFT JOIN LATERAL (SELECT * FROM exam_attempts x WHERE x.exam_id=e.id AND x.student_id=${me}::uuid ORDER BY x.attempt_number DESC LIMIT 1) a ON true
    WHERE a.id IS NOT NULL OR (e.status IN ('scheduled','published','live') AND e.closes_at>now() AND (e.school IS NULL OR e.school=${student.school}))
    ORDER BY e.opens_at LIMIT 200`;
   const now=Date.now();
   const exams=rows.map((r:any)=>{
    const {attemptStatus,available,score,total,passMark,...exam}=r;
    const state=attemptStatus==="in_progress"?"started":attemptStatus?"submitted":new Date(r.opens).getTime()>now?"upcoming":"open";
    const result=attemptStatus==="released"?{score:Number(score),total:Number(total),passMark:Number(passMark)}:null;
    return {...exam,state,result};
   });
   return res.status(200).json({data:{name:student.name,now:new Date(now).toISOString(),exams}});
  }

  if(req.method==="POST"){
   const body=parseBody(req),action=String(body.action??"");
   if(action==="school"){
    // Chosen once. After that only the admin can change it, so nobody can switch to see another school's exam.
    const school=schoolValue(body.school);
    await sql`UPDATE app_users SET school=${school},updated_at=now() WHERE auth_user_id=${me}::uuid AND school IS NULL`;
    const [row]=await sql`SELECT school FROM app_users WHERE auth_user_id=${me}::uuid`;
    return res.status(200).json({data:{school:row.school}});
   }
   if(action==="start"){
    const examId=uuidValue(body.examId,"Exam ID");
    const existing=async()=>(await sql`SELECT id,status::text AS status FROM exam_attempts WHERE exam_id=${examId}::uuid AND student_id=${me}::uuid ORDER BY attempt_number DESC LIMIT 1`)[0];
    const before=await existing();
    if(before?.status==="in_progress")await sql`
     UPDATE invigilation_events SET event_metadata=event_metadata||jsonb_build_object('seconds',round(extract(epoch FROM now()-occurred_at)))
     WHERE attempt_id=${before.id}::uuid AND event_type='left_page' AND NOT event_metadata ? 'seconds'`;
    if(before?.status==="in_progress")return res.status(200).json({data:await attemptPaper(before.id)});
    if(before)throw new ApiError(409,"You have already submitted this exam.");
    const [exam]=await sql`SELECT opens_at,closes_at,school,status::text AS status,randomise_questions AS randomise,shuffle_options AS shuffle FROM exams WHERE id=${examId}::uuid`;
    if(exam?.school&&exam.school!==student.school)throw new ApiError(403,"This exam is for another school.");
    if(!exam||!["scheduled","published","live"].includes(exam.status)||new Date(exam.closes_at).getTime()<=Date.now())throw new ApiError(409,"This exam has closed.");
    if(new Date(exam.opens_at).getTime()>Date.now())throw new ApiError(409,"This exam hasn't opened yet.");
    const bank=await sql`
     SELECT q.id,q.prompt,q.question_type::text AS type,COALESCE(eq.marks_override,q.default_marks) AS marks,
      COALESCE((SELECT json_agg(json_build_object('key',o.option_key,'text',o.option_text) ORDER BY o.sort_order) FROM question_options o WHERE o.question_id=q.id),'[]'::json) AS options
     FROM exam_questions eq JOIN questions q ON q.id=eq.question_id WHERE eq.exam_id=${examId}::uuid ORDER BY eq.position`;
    const paper=(exam.randomise?shuffled(bank):bank).map((q:any,i:number)=>({id:q.id,position:i+1,marks:Number(q.marks),
     snapshot:{type:q.type,prompt:q.prompt,options:exam.shuffle?shuffled(q.options):q.options}}));
    const attemptId=crypto.randomUUID();
    try{
     // Each student gets the full time, but never past the closing time.
     const [made]=await sql.transaction([
      sql`INSERT INTO exam_attempts(id,exam_id,student_id,attempt_number,deadline_at,total_score)
       SELECT ${attemptId}::uuid,e.id,${me}::uuid,1,LEAST(now()+e.duration_seconds*interval '1 second',e.closes_at),e.total_score
       FROM exams e WHERE e.id=${examId}::uuid AND e.status IN ('scheduled','published','live') AND e.opens_at<=now() AND e.closes_at>now() RETURNING id`,
      sql`INSERT INTO attempt_questions(attempt_id,question_id,position,marks_available,question_snapshot)
       SELECT a.id,x.id,x.position,x.marks,x.snapshot FROM exam_attempts a
       CROSS JOIN jsonb_to_recordset(${JSON.stringify(paper)}::jsonb) AS x(id uuid,position int,marks numeric,snapshot jsonb) WHERE a.id=${attemptId}::uuid`
     ]);
     if(!made.length)throw new ApiError(409,"This exam has closed.");
    }catch(error:any){
     if(error?.code!=="23505")throw error; // Tapped twice, or opened on two phones: use the one that was made first.
    }
    const attempt=await existing();
    return res.status(200).json({data:await attemptPaper(attempt.id)});
   }
   const attemptId=uuidValue(body.attemptId,"Attempt ID");
   if(action==="save"){
    const saved=await saveAnswers(attemptId,body.answers);
    return res.status(200).json({data:{saved,...await attemptState(attemptId)}});
   }
   if(action==="ping"){
    await sql`UPDATE exam_attempts SET last_activity_at=now() WHERE id=${attemptId}::uuid AND student_id=${me}::uuid AND status='in_progress'`;
    // The phone reports leaving at once, then again on return. If the first report was lost, the second one still records it.
    if(Array.isArray(body.away))for(const item of body.away.slice(0,20)){
     const eventId=uuidValue(item?.id,"Event ID"),back=item.seconds!==undefined&&item.seconds!==null;
     const seconds=back?Math.round(numberValue(item.seconds,"Seconds",0,86400)):0,details=JSON.stringify(back?{seconds}:{});
     await sql`
      INSERT INTO invigilation_events(id,attempt_id,event_type,severity,description,event_metadata,occurred_at)
      SELECT ${eventId}::uuid,a.id,'left_page','warning','Left the exam page',${details}::jsonb,GREATEST(now()-${seconds}*interval '1 second',a.started_at)
      FROM exam_attempts a WHERE a.id=${attemptId}::uuid AND a.student_id=${me}::uuid AND a.status='in_progress'
       AND (SELECT count(*) FROM invigilation_events i WHERE i.attempt_id=a.id)<500
      ON CONFLICT(id) DO UPDATE SET event_metadata=invigilation_events.event_metadata||EXCLUDED.event_metadata
      WHERE invigilation_events.attempt_id=EXCLUDED.attempt_id AND NOT invigilation_events.event_metadata ? 'seconds'`;
    }
    return res.status(200).json({data:await attemptState(attemptId)});
   }
   if(action==="submit"){
    if(Array.isArray(body.answers)&&body.answers.length)await saveAnswers(attemptId,body.answers);
    await sql`SELECT hots_finalize_attempt(id,${body.timeUp===true}) FROM exam_attempts WHERE id=${attemptId}::uuid AND student_id=${me}::uuid AND status='in_progress'`;
    return res.status(200).json({data:await attemptState(attemptId)});
   }
   throw new ApiError(400,"Unsupported action.");
  }
  return sendMethodNotAllowed(res,["GET","POST"]);
 }catch(error){return sendError(res,error);}
}
