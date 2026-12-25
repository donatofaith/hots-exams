import { ApiError,audit,database,parseBody,requireAdmin,sendError,sendMethodNotAllowed,uuidValue } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const rows=await sql`
    SELECT p.auth_user_id AS id,p.full_name AS name,u.email,p.account_status::text AS status,p.created_at AS "createdAt",
     (SELECT count(*)::int FROM exam_attempts a WHERE a.student_id=p.auth_user_id) AS exams
    FROM app_users p JOIN neon_auth."user" u ON u.id=p.auth_user_id
    WHERE p.role='student' ORDER BY p.full_name LIMIT 3000
   `;
   return res.status(200).json({data:rows});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),id=uuidValue(body.id,"Student ID"),action=String(body.action??"");
   if(!["remove","restore"].includes(action))throw new ApiError(400,"Unsupported student action.");
   const status=action==="remove"?"suspended":"active";
   const rows=await sql`UPDATE app_users SET account_status=${status}::hots_account_status,updated_at=now() WHERE auth_user_id=${id}::uuid AND role='student' RETURNING auth_user_id`;
   if(!rows.length)throw new ApiError(404,"Student not found.");
   await audit(admin.id,action==="remove"?"student.removed":"student.restored","student",id);
   return res.status(200).json({ok:true,status});
  }
  return sendMethodNotAllowed(res,["GET","PATCH"]);
 }catch(error){return sendError(res,error);}
}
