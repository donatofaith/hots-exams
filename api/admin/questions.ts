import { ApiError,audit,database,numberValue,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue,uuidValue } from "../../server/admin.js";
const types:Record<string,string>={"Multiple choice":"single_choice","Multiple select":"multiple_select","True / false":"true_false","Short answer":"short_answer","Essay":"essay",single_choice:"single_choice",multiple_select:"multiple_select",true_false:"true_false",short_answer:"short_answer",essay:"essay"};
function normalise(value:unknown) {
 if(!value||typeof value!=="object"||Array.isArray(value))throw new ApiError(400,"Each question must be an object.");
 const input=value as Record<string,unknown>;
 const courseCode=stringValue(input.courseCode??input.course_code,"Course code",24).toUpperCase();
 const topic=typeof input.topic==="string"&&input.topic.trim()?input.topic.trim().slice(0,160):"General";
 const prompt=stringValue(input.prompt??input.question,"Question",10000);
 const rawType=stringValue(input.type,"Question type",40),questionType=types[rawType];
 if(!questionType)throw new ApiError(400,"Unsupported question type.");
 const marks=numberValue(input.marks,"Marks",0.01,1000),difficulty=String(input.difficulty??"Medium").toLowerCase();
 if(!["easy","medium","hard"].includes(difficulty))throw new ApiError(400,"Difficulty must be easy, medium or hard.");
 let options:{key:string;text:string}[]=[];
 if(Array.isArray(input.options))options=input.options.map((x:any,i)=>({key:String(x.key??String.fromCharCode(65+i)).trim().toUpperCase(),text:String(x.text??"").trim()})).filter(x=>x.text);
 else options=["A","B","C","D"].map(k=>({key:k,text:String(input["option"+k]??"").trim()})).filter(x=>x.text);
 let answer:any=input.answerPayload&&typeof input.answerPayload==="object"?input.answerPayload:null;
 if(!answer&&questionType==="single_choice")answer={correctOptionKeys:[String(input.answer??input.correct_answer??"").trim().toUpperCase()]};
 if(!answer&&questionType==="multiple_select")answer={correctOptionKeys:String(input.answer??input.correct_answer??"").split(/[;,]/).map((x:string)=>x.trim().toUpperCase()).filter(Boolean)};
 if(!answer&&questionType==="true_false")answer={correctValue:String(input.answer??input.correct_answer??"").toLowerCase()==="true"};
 if(!answer&&questionType==="short_answer")answer={acceptedAnswers:String(input.answer??input.correct_answer??"").split("|").map((x:string)=>x.trim()).filter(Boolean)};
 if(!answer&&questionType==="essay")answer={rubric:String(input.markingNotes??"").trim()};
 if(questionType==="single_choice"||questionType==="multiple_select"){
  const keys=Array.isArray(answer.correctOptionKeys)?answer.correctOptionKeys.map(String):[];
  if(options.length<2||keys.length===0||keys.some((key:string)=>!options.some(o=>o.key===key)))throw new ApiError(400,"Provide at least two options and a valid correct answer.");
  if(questionType==="single_choice"&&keys.length!==1)throw new ApiError(400,"Multiple-choice questions need one correct option.");
 }
 if(questionType==="short_answer"&&!answer.acceptedAnswers?.length)throw new ApiError(400,"Provide at least one accepted answer.");
 return {courseCode,topic,prompt,questionType,marks,difficulty,options,answer};
}
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const course=typeof req.query?.course==="string"?req.query.course:null;
   const rows=await sql`
    SELECT q.id,c.code AS "courseCode",COALESCE(t.name,'General') AS topic,q.prompt,
      q.question_type::text AS "questionType",q.default_marks AS marks,q.difficulty,q.created_at AS "createdAt",
      COALESCE((SELECT json_agg(json_build_object('key',o.option_key,'text',o.option_text) ORDER BY o.sort_order) FROM question_options o WHERE o.question_id=q.id),'[]'::json) AS options,
      ak.answer_payload AS "answerPayload",ak.marking_notes AS "markingNotes"
    FROM questions q JOIN courses c ON c.id=q.course_id
    LEFT JOIN topics t ON t.id=q.topic_id LEFT JOIN question_answer_keys ak ON ak.question_id=q.id
    WHERE q.is_active=true AND (${course}::text IS NULL OR c.code=${course})
    ORDER BY q.created_at DESC LIMIT 2000
   `;
   return res.status(200).json({data:rows});
  }
  if(req.method==="POST"){
   const body=parseBody(req),inputs=Array.isArray(body.questions)?body.questions:[body];
   if(inputs.length<1||inputs.length>5000)throw new ApiError(400,"Submit between 1 and 5,000 questions at a time.");
   const items=inputs.map(normalise),codes=[...new Set(items.map((x:any)=>x.courseCode))];
   const available=await sql` SELECT id,code FROM courses WHERE is_active=true AND code=ANY(${codes}::text[]) `;
   const ids=new Map(available.map((x:any)=>[x.code,x.id]));
   const missing=codes.filter((code:string)=>!ids.has(code));
   if(missing.length)throw new ApiError(400,"Unknown course code(s): "+missing.join(", "));
   const queries:any[]=[],created:string[]=[];
   for(const item of items){
    const id=crypto.randomUUID();created.push(id);const courseId=ids.get(item.courseCode);
    queries.push(sql` INSERT INTO topics(id,course_id,name) VALUES(${crypto.randomUUID()}::uuid,${courseId}::uuid,${item.topic}) ON CONFLICT(course_id,name) DO NOTHING `);
    queries.push(sql`
     INSERT INTO questions(id,course_id,topic_id,created_by,question_type,prompt,default_marks,difficulty)
     VALUES(${id}::uuid,${courseId}::uuid,(SELECT id FROM topics WHERE course_id=${courseId}::uuid AND name=${item.topic}),${admin.id}::uuid,${item.questionType}::hots_question_type,${item.prompt},${item.marks},${item.difficulty})
    `);
    item.options.forEach((o:any,i:number)=>queries.push(sql` INSERT INTO question_options(question_id,option_key,option_text,sort_order) VALUES(${id}::uuid,${o.key},${o.text},${i}) `));
    queries.push(sql` INSERT INTO question_answer_keys(question_id,answer_payload,marking_notes) VALUES(${id}::uuid,${JSON.stringify(item.answer)}::jsonb,${item.questionType==="essay"?String(item.answer.rubric??""):null}) `);
    queries.push(sql` INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,'question.created','question',${id}::uuid,${JSON.stringify({courseCode:item.courseCode,type:item.questionType})}::jsonb) `);
   }
   await sql.transaction(queries);
   return res.status(201).json({data:{created:created.length,ids:created}});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),id=uuidValue(body.id,"Question ID"),item=normalise(body);
   await sql`SELECT hots_finalize_due()`;
   const [found]=await sql`
    SELECT q.course_id,EXISTS(SELECT 1 FROM attempt_questions aq JOIN exam_attempts a ON a.id=aq.attempt_id WHERE aq.question_id=q.id AND a.status='in_progress') AS writing
    FROM questions q WHERE q.id=${id}::uuid AND q.is_active=true`;
   if(!found)throw new ApiError(404,"This question no longer exists.");
   // Changing the answer while someone is writing would mark them against a question they never saw.
   if(found.writing)throw new ApiError(409,"Students are writing an exam with this question right now. Edit it after they finish.");
   const queries:any[]=[
    sql`UPDATE questions SET question_type=${item.questionType}::hots_question_type,prompt=${item.prompt},default_marks=${item.marks} WHERE id=${id}::uuid`,
    sql`DELETE FROM question_options WHERE question_id=${id}::uuid`
   ];
   const options=["single_choice","multiple_select"].includes(item.questionType)?item.options:[];
   options.forEach((o:any,i:number)=>queries.push(sql`INSERT INTO question_options(question_id,option_key,option_text,sort_order) VALUES(${id}::uuid,${o.key},${o.text},${i})`));
   queries.push(sql`
    INSERT INTO question_answer_keys(question_id,answer_payload,marking_notes) VALUES(${id}::uuid,${JSON.stringify(item.answer)}::jsonb,${item.questionType==="essay"?String(item.answer.rubric??""):null})
    ON CONFLICT(question_id) DO UPDATE SET answer_payload=EXCLUDED.answer_payload,marking_notes=EXCLUDED.marking_notes,updated_at=now()`);
   queries.push(sql`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,'question.edited','question',${id}::uuid,${JSON.stringify({type:item.questionType})}::jsonb)`);
   await sql.transaction(queries);
   return res.status(200).json({ok:true});
  }
  if(req.method==="DELETE"){
   const id=String(req.query?.id??"");if(!id)throw new ApiError(400,"Question ID is required.");
   const rows=await sql` UPDATE questions SET is_active=false,updated_at=now() WHERE id=${id}::uuid RETURNING id `;
   if(!rows.length)return res.status(404).json({error:"Question not found."});
   await audit(admin.id,"question.archived","question",id);return res.status(200).json({ok:true});
  }
  return sendMethodNotAllowed(res,["GET","POST","PATCH","DELETE"]);
 }catch(error){return sendError(res,error);}
}