import { ApiError,audit,database,numberValue,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const rows=await sql`
    SELECT e.id,e.title,c.title AS course,e.opens_at AS opens,e.closes_at AS closes,
      e.duration_seconds/60 AS duration,e.questions_per_attempt AS count,e.total_score AS total,
      e.score_mode::text AS "scoreMode",e.status::text AS status,e.max_attempts AS "maxAttempts",
      e.randomise_questions AS randomise,e.shuffle_options AS shuffle,e.published_at AS "publishedAt",
      (SELECT count(*)::int FROM exam_questions eq WHERE eq.exam_id=e.id) AS "selectedQuestions"
    FROM exams e JOIN courses c ON c.id=e.course_id ORDER BY e.created_at DESC LIMIT 1000
   `;
   return res.status(200).json({data:rows});
  }
  if(req.method==="POST"){
   const body=parseBody(req),id=crypto.randomUUID();
   const [defaults]=await sql`SELECT default_questions_per_exam AS questions,default_total_score AS total,default_duration_minutes AS duration,default_max_attempts AS attempts,default_score_mode::text AS "scoreMode",default_randomise_questions AS randomise,default_shuffle_options AS shuffle,default_pass_score AS pass_score,default_allow_backtracking AS backtracking,default_show_result_immediately AS show_result_immediately FROM platform_settings WHERE id=1`;
   const title=stringValue(body.title,"Examination title",180),code=stringValue(body.courseCode??body.course,"Course code",24).toUpperCase();
   const count=numberValue(body.count??body.questions??defaults?.questions??60,"Questions per attempt",1,500);
   const total=numberValue(body.total??body.totalMarks??defaults?.total??100,"Total score",1,100000);
   const duration=numberValue(body.duration??defaults?.duration??60,"Duration",1,600),maxAttempts=numberValue(body.maxAttempts??body.attempts??defaults?.attempts??1,"Allowed attempts",1,10);
   const opens=body.opens?new Date(String(body.opens)):null,closes=body.closes?new Date(String(body.closes)):null;
   if((opens&&Number.isNaN(opens.getTime()))||(closes&&Number.isNaN(closes.getTime()))||(opens&&closes&&closes<=opens))throw new ApiError(400,"Closing time must be after opening time.");
   const course=await sql` SELECT id FROM courses WHERE code=${code} AND is_active=true LIMIT 1 `;
   if(!course.length)throw new ApiError(400,"Select an active course.");
   const scoreMode=(body.scoreMode??defaults?.scoreMode)==="direct"?"direct":"normalise";
   const passScore=numberValue(body.passScore??defaults?.pass_score??40,"Pass mark",0,total);
   const randomise=(body.randomise??defaults?.randomise)!==false,shuffle=(body.shuffle??defaults?.shuffle)!==false;
   const backtracking=(body.backtracking??defaults?.backtracking)!==false,showResultImmediately=(body.showResultImmediately??defaults?.show_result_immediately)===true;
   await sql.transaction([
    sql`
     INSERT INTO exams(id,course_id,title,status,opens_at,closes_at,duration_seconds,questions_per_attempt,total_score,pass_score,score_mode,max_attempts,randomise_questions,shuffle_options,allow_backtracking,show_result_immediately,created_by)
     VALUES(${id}::uuid,${course[0].id}::uuid,${title},'draft',${opens?.toISOString()??null}::timestamptz,${closes?.toISOString()??null}::timestamptz,${duration*60},${count},${total},${passScore},${scoreMode}::hots_score_mode,${maxAttempts},${randomise},${shuffle},${backtracking},${showResultImmediately},${admin.id}::uuid)
    `,
    sql` INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,'exam.created','exam',${id}::uuid,${JSON.stringify({title,courseCode:code,count,total,passScore,scoreMode,backtracking,showResultImmediately})}::jsonb) `
   ]);
   const [created]=await sql`
    SELECT e.id,e.title,c.title AS course,e.opens_at AS opens,e.closes_at AS closes,e.duration_seconds/60 AS duration,e.questions_per_attempt AS count,e.total_score AS total,e.score_mode::text AS "scoreMode",e.status::text AS status,e.max_attempts AS "maxAttempts",e.randomise_questions AS randomise,e.shuffle_options AS shuffle
    FROM exams e JOIN courses c ON c.id=e.course_id WHERE e.id=${id}::uuid
   `;
   return res.status(201).json({data:created});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),id=stringValue(body.id,"Exam ID",64);
   if(body.action!=="publish")throw new ApiError(400,"Unsupported examination action.");
   const list=await sql` SELECT id,course_id,questions_per_attempt,total_score,score_mode::text AS score_mode,opens_at,status::text AS status FROM exams WHERE id=${id}::uuid `;
   const exam=list[0] as any;if(!exam)return res.status(404).json({error:"Examination not found."});
   if(exam.status!=="draft")throw new ApiError(409,"Only draft examinations can be published.");
   const available=await sql`
     SELECT id,default_marks FROM questions WHERE course_id=${exam.course_id}::uuid AND is_active=true ORDER BY random() LIMIT ${Number(exam.questions_per_attempt)}
   `;
   if(available.length!==Number(exam.questions_per_attempt))throw new ApiError(409,"This course does not have enough active questions for this paper.");
   const sum=available.reduce((n:number,q:any)=>n+Number(q.default_marks),0);
   if(exam.score_mode==="direct"&&Math.abs(sum-Number(exam.total_score))>0.001)throw new ApiError(409,"The selected question marks do not equal the configured total.");
   const next=exam.opens_at&&new Date(exam.opens_at).getTime()>Date.now()?"scheduled":"published";
   const queries:any[]=[];
   available.forEach((q:any,i:number)=>queries.push(sql` INSERT INTO exam_questions(exam_id,question_id,position) VALUES(${id}::uuid,${q.id}::uuid,${i+1}) ON CONFLICT(exam_id,question_id) DO NOTHING `));
   queries.push(sql` UPDATE exams SET status=${next}::hots_exam_status,published_at=now(),updated_at=now() WHERE id=${id}::uuid `);
   queries.push(sql` INSERT INTO exam_assignments(exam_id,student_id) SELECT ${id}::uuid,ce.student_id FROM course_enrollments ce WHERE ce.course_id=${exam.course_id}::uuid AND ce.status='active' ON CONFLICT DO NOTHING `);
   queries.push(sql` INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,'exam.published','exam',${id}::uuid,${JSON.stringify({selectedQuestions:available.length,status:next})}::jsonb) `);
   await sql.transaction(queries);
   return res.status(200).json({ok:true,status:next,selectedQuestions:available.length});
  }
  return sendMethodNotAllowed(res,["GET","POST","PATCH"]);
 }catch(error){return sendError(res,error);}
}