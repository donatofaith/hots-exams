import { ApiError,audit,database,parseBody,requireAdmin,sendError,schoolValue,sendMethodNotAllowed,uuidValue } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const rows=await sql`
    SELECT p.auth_user_id AS id,p.full_name AS name,u.email,p.account_status::text AS status,p.school,p.created_at AS "createdAt",
     (SELECT count(*)::int FROM exam_attempts a WHERE a.student_id=p.auth_user_id) AS exams
    FROM app_users p JOIN neon_auth."user" u ON u.id=p.auth_user_id
    WHERE p.role='student' ORDER BY p.full_name LIMIT 3000
   `;
   return res.status(200).json({data:rows});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req),id=uuidValue(body.id,"Student ID"),action=String(body.action??"");
   if(action==="school"){
    const school=schoolValue(body.school);
    const moved=await sql`UPDATE app_users SET school=${school},updated_at=now() WHERE auth_user_id=${id}::uuid AND role='student' RETURNING auth_user_id`;
    if(!moved.length)throw new ApiError(404,"Student not found.");
    await audit(admin.id,"student.school_changed","student",id,{school});
    return res.status(200).json({ok:true,school});
   }
   if(!["remove","restore"].includes(action))throw new ApiError(400,"Unsupported student action.");
   const status=action==="remove"?"suspended":"active";
   const rows=await sql`UPDATE app_users SET account_status=${status}::hots_account_status,updated_at=now() WHERE auth_user_id=${id}::uuid AND role='student' RETURNING auth_user_id`;
   if(!rows.length)throw new ApiError(404,"Student not found.");
   await audit(admin.id,action==="remove"?"student.removed":"student.restored","student",id);
   return res.status(200).json({ok:true,status});
  }
  if(req.method==="DELETE"){
   const id=uuidValue(req.query?.id,"Student ID");
   await sql`SELECT hots_finalize_due()`;
   const [student]=await sql`
    SELECT p.full_name AS name,(SELECT count(*)::int FROM exam_attempts a WHERE a.student_id=p.auth_user_id) AS exams,
     EXISTS(SELECT 1 FROM exam_attempts a WHERE a.student_id=p.auth_user_id AND a.status='in_progress') AS writing
    FROM app_users p WHERE p.auth_user_id=${id}::uuid AND p.role='student'`;
   if(!student)throw new ApiError(404,"Student not found.");
   if(student.writing)throw new ApiError(409,student.name+" is writing an exam right now. Block them, or wait until they finish.");
   // Exams first, then the login. The profile and open sessions go with the login. Each step only ever touches a student.
   await sql.transaction([
    sql`DELETE FROM exam_attempts WHERE student_id=(SELECT auth_user_id FROM app_users WHERE auth_user_id=${id}::uuid AND role='student')`,
    sql`DELETE FROM neon_auth."user" WHERE id=(SELECT auth_user_id FROM app_users WHERE auth_user_id=${id}::uuid AND role='student')`,
    sql`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(${admin.id}::uuid,'student.deleted','student',${id}::uuid,${JSON.stringify({exams:student.exams})}::jsonb)`
   ]);
   return res.status(200).json({ok:true});
  }
  return sendMethodNotAllowed(res,["GET","PATCH","DELETE"]);
 }catch(error){return sendError(res,error);}
}
