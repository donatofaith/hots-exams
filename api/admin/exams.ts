import { ApiError,audit,database,lagosDate,numberValue,parseBody,requireAdmin,schoolValue,sendError,sendMethodNotAllowed,stringValue,uuidValue } from "../../server/admin.js";

const MINUTE=60_000;
const whole=(value:unknown,label:string,min:number,max:number)=>{
 const n=numberValue(value,label,min,max);
 if(!Number.isInteger(n))throw new ApiError(400,label+" must be a whole number.");
 return n;
};

export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  // Picks the questions for a paper, or explains why it cannot.
  const pick=async(courseId:string,count:number,mode:string,total:number)=>{
   const rows=await sql`SELECT id,default_marks FROM questions WHERE course_id=${courseId}::uuid AND is_active=true ORDER BY random() LIMIT ${count}`;
   if(rows.length<count)throw new ApiError(409,"This course has "+rows.length+" question"+(rows.length===1?"":"s")+". Add "+(count-rows.length)+" more, or set fewer questions.");
   const sum=rows.reduce((n:number,q:any)=>n+Number(q.default_marks),0);
   if(mode==="direct"&&Math.abs(sum-total)>0.001)throw new ApiError(409,"The question marks add up to "+sum+", not "+total+".");
   return rows.map((q:any)=>q.id as string);
  };
  const addQuestions=(examId:string,ids:string[])=>sql`
   INSERT INTO exam_questions(exam_id,question_id,position)
   SELECT ${examId}::uuid,q.id,q.n FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS q(id,n) ON CONFLICT DO NOTHING`;
  const log=(action:string,id:string,details:Record<string,unknown>={})=>sql`
   INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,${action},'exam',${id}::uuid,${JSON.stringify(details)}::jsonb)`;

  if(req.method==="GET"){
   await sql`SELECT hots_finalize_due()`;
   const rows=await sql`
    SELECT e.id,e.title,e.school,c.title AS course,c.code AS "courseCode",e.opens_at AS opens,e.closes_at AS closes,
      (e.duration_seconds/60)::int AS duration,e.questions_per_attempt AS count,e.total_score AS total,e.pass_score AS "passScore",
      e.score_mode::text AS "scoreMode",
      CASE WHEN e.status IN ('draft','archived') THEN e.status::text
           WHEN e.status IN ('closed','completed') OR e.closes_at<=now() THEN 'ended'
           WHEN e.opens_at<=now() OR e.opens_at IS NULL THEN 'running' ELSE 'upcoming' END AS status,
      (SELECT count(*)::int FROM exam_attempts a WHERE a.exam_id=e.id) AS started,
      (SELECT count(*)::int FROM exam_attempts a WHERE a.exam_id=e.id AND a.status='in_progress') AS writing
    FROM exams e JOIN courses c ON c.id=e.course_id WHERE e.status<>'archived' ORDER BY e.opens_at DESC NULLS FIRST LIMIT 1000
   `;
   return res.status(200).json({data:rows,now:new Date().toISOString()});
  }
  if(req.method==="POST"){
   const body=parseBody(req),id=crypto.randomUUID();
   const [defaults]=await sql`SELECT default_total_score AS total,default_pass_score AS pass,default_score_mode::text AS mode,default_randomise_questions AS randomise,default_shuffle_options AS shuffle FROM platform_settings WHERE id=1`;
   const school=schoolValue(body.school,true),code=stringValue(body.courseCode,"Course",24).toUpperCase();
   const [course]=await sql`SELECT id,title,school FROM courses WHERE code=${code} AND is_active=true LIMIT 1`;
   if(!course)throw new ApiError(400,"Choose a course.");
   if(course.school&&course.school!==school)throw new ApiError(400,"That course belongs to another school.");
   const title=typeof body.title==="string"&&body.title.trim()?stringValue(body.title,"Exam name",180):course.title;
   const count=whole(body.count,"Questions",1,500),duration=whole(body.duration,"Minutes",1,600);
   const lateMinutes=whole(body.lateMinutes??15,"Extra time for late students",0,240);
   const total=Number(defaults?.total??100),pass=Math.min(Number(defaults?.pass??40),total),mode=defaults?.mode==="direct"?"direct":"normalise";
   const opens=lagosDate(body.opens,"Start time"),closes=new Date(opens.getTime()+(duration+lateMinutes)*MINUTE);
   if(closes.getTime()<=Date.now())throw new ApiError(400,"That time has already passed. Choose a later start time.");
   const ids=await pick(course.id,count,mode,total);
   await sql.transaction([
    sql`
     INSERT INTO exams(id,course_id,title,school,status,opens_at,closes_at,duration_seconds,questions_per_attempt,total_score,pass_score,score_mode,max_attempts,randomise_questions,shuffle_options,published_at,created_by)
     VALUES(${id}::uuid,${course.id}::uuid,${title},${school},'published',${opens.toISOString()}::timestamptz,${closes.toISOString()}::timestamptz,${duration*60},${count},${total},${pass},${mode}::hots_score_mode,1,${defaults?.randomise!==false},${defaults?.shuffle!==false},now(),${admin.id}::uuid)
    `,
    addQuestions(id,ids),log("exam.set",id,{title,school,count,duration,lateMinutes,opens:opens.toISOString()})
   ]);
   return res.status(201).json({data:{id}});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),id=uuidValue(body.id,"Exam ID"),action=String(body.action??"");
   const [exam]=await sql`
    SELECT id,course_id,questions_per_attempt,total_score,score_mode::text AS score_mode,opens_at,closes_at,duration_seconds,status::text AS status,
     (SELECT count(*)::int FROM exam_attempts a WHERE a.exam_id=exams.id) AS started
    FROM exams WHERE id=${id}::uuid`;
   if(!exam)throw new ApiError(404,"Exam not found.");
   const open=["scheduled","published","live"].includes(exam.status)&&(!exam.closes_at||new Date(exam.closes_at).getTime()>Date.now());

   if(action==="publish"){
    if(exam.status!=="draft")throw new ApiError(409,"This exam is already set.");
    if(!exam.opens_at||!exam.closes_at)throw new ApiError(409,"This draft has no date. Set it again as a new exam.");
    const ids=await pick(exam.course_id,Number(exam.questions_per_attempt),exam.score_mode,Number(exam.total_score));
    await sql.transaction([addQuestions(id,ids),sql`UPDATE exams SET status='published',published_at=now() WHERE id=${id}::uuid AND status='draft'`,log("exam.published",id)]);
    return res.status(200).json({ok:true});
   }
   if(action==="move"){
    if(!open)throw new ApiError(409,"This exam has ended.");
    if(exam.started)throw new ApiError(409,"Students have started, so the start time can't change. You can add minutes instead.");
    const opens=lagosDate(body.opens,"Start time"),length=new Date(exam.closes_at).getTime()-new Date(exam.opens_at).getTime();
    const closes=new Date(opens.getTime()+length);
    if(closes.getTime()<=Date.now())throw new ApiError(400,"That time has already passed. Choose a later start time.");
    await sql.transaction([sql`UPDATE exams SET opens_at=${opens.toISOString()}::timestamptz,closes_at=${closes.toISOString()}::timestamptz WHERE id=${id}::uuid`,log("exam.moved",id,{opens:opens.toISOString()})]);
    return res.status(200).json({ok:true});
   }
   if(action==="extend"){
    const minutes=whole(body.minutes??10,"Minutes",1,120);
    if(!open)throw new ApiError(409,"This exam has ended.");
    await sql.transaction([
     sql`UPDATE exams SET closes_at=closes_at+${minutes}*interval '1 minute',duration_seconds=duration_seconds+${minutes}*60 WHERE id=${id}::uuid`,
     sql`UPDATE exam_attempts SET deadline_at=deadline_at+${minutes}*interval '1 minute' WHERE exam_id=${id}::uuid AND status='in_progress'`,
     log("exam.extended",id,{minutes})
    ]);
    return res.status(200).json({ok:true});
   }
   if(action==="end"){
    if(!open)throw new ApiError(409,"This exam has already ended.");
    if(exam.opens_at&&new Date(exam.opens_at).getTime()>Date.now())throw new ApiError(409,"This exam hasn't started. Cancel it instead.");
    await sql.transaction([
     sql`UPDATE exams SET status='closed',closes_at=GREATEST(now(),opens_at+interval '1 second') WHERE id=${id}::uuid`,
     sql`SELECT hots_finalize_attempt(id,true) FROM exam_attempts WHERE exam_id=${id}::uuid AND status='in_progress'`,
     log("exam.ended",id)
    ]);
    return res.status(200).json({ok:true});
   }
   if(action==="cancel"){
    if(exam.started)throw new ApiError(409,"Students have started this exam. End it instead.");
    await sql`UPDATE exams SET status='archived' WHERE id=${id}::uuid`;
    await audit(admin.id,"exam.cancelled","exam",id);
    return res.status(200).json({ok:true});
   }
   throw new ApiError(400,"Unsupported exam action.");
  }
  return sendMethodNotAllowed(res,["GET","POST","PATCH"]);
 }catch(error){return sendError(res,error);}
}
