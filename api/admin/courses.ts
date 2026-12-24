import { audit,database,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue } from "../../server/admin.js";
export default async function handler(req:any,res:any) {
 try {
  const admin=await requireAdmin(req); const sql=database();
  if(req.method==="GET") {
   const rows=await sql`
    SELECT c.id,c.code,c.title AS name,c.department,c.description,c.is_active,
      (SELECT count(*)::int FROM questions q WHERE q.course_id=c.id AND q.is_active=true) AS questions,
      (SELECT count(*)::int FROM course_enrollments e WHERE e.course_id=c.id AND e.status='active') AS students
    FROM courses c ORDER BY c.code
   `;
   return res.status(200).json({data:rows});
  }
  if(req.method==="POST") {
   const body=parseBody(req), id=crypto.randomUUID();
   const code=stringValue(body.code,"Course code",24).toUpperCase();
   const name=stringValue(body.name,"Course name",180);
   const department=typeof body.department==="string"?body.department.trim().slice(0,120):null;
   const description=typeof body.description==="string"?body.description.trim().slice(0,2000):null;
   await sql.transaction([
    sql` INSERT INTO courses (id,code,title,department,description,created_by) VALUES (${id}::uuid,${code},${name},${department},${description},${admin.id}::uuid) `,
    sql` INSERT INTO audit_logs (actor_id,action,entity_type,entity_id,details) VALUES (${admin.id}::uuid,'course.created','course',${id}::uuid,${JSON.stringify({code,title:name})}::jsonb) `
   ]);
   const [created]=await sql` SELECT id,code,title AS name,department,0::int AS questions,0::int AS students FROM courses WHERE id=${id}::uuid `;
   return res.status(201).json({data:created});
  }
  if(req.method==="PATCH") {
   const body=parseBody(req),id=stringValue(body.id,"Course ID",64),name=stringValue(body.name,"Course name",180);
   const department=typeof body.department==="string"?body.department.trim().slice(0,120):null;
   const rows=await sql` UPDATE courses SET title=${name},department=${department},updated_at=now() WHERE id=${id}::uuid RETURNING id,code,title AS name,department `;
   if(!rows.length)return res.status(404).json({error:"Course not found."});
   await audit(admin.id,"course.updated","course",id,{name,department});
   return res.status(200).json({data:rows[0]});
  }
  if(req.method==="DELETE") {
   const id=String(req.query?.id??""); if(!id)return res.status(400).json({error:"Course ID is required."});
   const rows=await sql` UPDATE courses SET is_active=false,updated_at=now() WHERE id=${id}::uuid RETURNING id `;
   if(!rows.length)return res.status(404).json({error:"Course not found."});
   await audit(admin.id,"course.archived","course",id); return res.status(200).json({ok:true});
  }
  return sendMethodNotAllowed(res,["GET","POST","PATCH","DELETE"]);
 }catch(error){return sendError(res,error);}
}