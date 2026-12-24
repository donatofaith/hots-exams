import { ApiError,audit,database,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue } from "../../server/admin.js";
function normalise(value:unknown){
 if(!value||typeof value!=="object"||Array.isArray(value))throw new ApiError(400,"Each student must be an object.");
 const item=value as Record<string,unknown>;
 const name=stringValue(item.name,"Student name",180),studentNumber=stringValue(item.studentNumber??item.studentId??item.student_id,"Student number",64).toUpperCase();
 const email=stringValue(item.email,"Email",254).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new ApiError(400,"Invalid email for "+studentNumber+".");
 return {name,studentNumber,email};
}
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const rows=await sql`
    SELECT s.id,s.full_name AS name,s.student_number AS "studentId",s.email,s.account_status::text AS status,
     s.created_at AS "createdAt",s.auth_user_id AS "authUserId",
     COALESCE((SELECT count(*)::int FROM course_enrollments ce WHERE ce.student_id=s.auth_user_id AND ce.status='active'),0) AS courses
    FROM student_records s JOIN app_users au ON au.auth_user_id=s.auth_user_id AND au.role='student' AND au.account_status='active' JOIN neon_auth."user" u ON u.id=s.auth_user_id AND u."emailVerified"=true ORDER BY s.created_at DESC LIMIT 3000
   `;
   return res.status(200).json({data:rows});
  }
  if(req.method==="POST"){
   const body=parseBody(req),inputs=Array.isArray(body.students)?body.students:[body];
   if(inputs.length<1||inputs.length>1000)throw new ApiError(400,"Submit between 1 and 1,000 student records.");
   const items=inputs.map(normalise),queries:any[]=[],ids:string[]=[];
   for(const item of items){
    const id=crypto.randomUUID();ids.push(id);
    queries.push(sql` INSERT INTO student_records(id,full_name,student_number,email,created_by) VALUES(${id}::uuid,${item.name},${item.studentNumber},${item.email},${admin.id}::uuid) `);
    queries.push(sql` INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,'student_record.created','student_record',${id}::uuid,${JSON.stringify({studentNumber:item.studentNumber,email:item.email})}::jsonb) `);
   }
   try{await sql.transaction(queries);}catch{throw new ApiError(409,"A student number or email already exists. No records were imported.");}
   return res.status(201).json({data:{created:ids.length,ids}});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),id=stringValue(body.id,"Student record ID",64),status=String(body.status??"");
   if(!["pending","active","suspended"].includes(status))throw new ApiError(400,"Invalid student status.");
   const rows=await sql` UPDATE student_records SET account_status=${status}::hots_account_status,updated_at=now() WHERE id=${id}::uuid RETURNING id `;
   if(!rows.length)return res.status(404).json({error:"Student record not found."});
   await audit(admin.id,"student_record.status_changed","student_record",id,{status});return res.status(200).json({ok:true});
  }
  return sendMethodNotAllowed(res,["GET","POST","PATCH"]);
 }catch(error){return sendError(res,error);}
}