import { ApiError,audit,database,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue,uuidValue } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const rows=await sql`
    SELECT p.auth_user_id AS id,p.full_name AS name,u.email,(p.auth_user_id=${admin.id}::uuid) AS you
    FROM app_users p JOIN neon_auth."user" u ON u.id=p.auth_user_id
    WHERE p.role='admin' AND p.account_status='active' ORDER BY p.created_at`;
   return res.status(200).json({data:rows});
  }
  if(req.method==="POST"){
   const email=stringValue(parseBody(req).email,"Email",254).toLowerCase();
   // The person signs up and confirms their own email first, so an admin account always has a real owner.
   const [person]=await sql`
    SELECT p.auth_user_id AS id,p.role::text AS role,p.full_name AS name,p.account_status::text AS status,
     EXISTS(SELECT 1 FROM exam_attempts a WHERE a.student_id=p.auth_user_id AND a.status='in_progress') AS writing
    FROM neon_auth."user" u JOIN app_users p ON p.auth_user_id=u.id WHERE lower(u.email)=${email} AND u."emailVerified"=true LIMIT 1`;
   if(!person)throw new ApiError(404,"Nobody has registered with that email yet. Ask them to create an account and log in once, then add them here.");
   if(person.role==="admin")throw new ApiError(409,person.name+" is already an admin.");
   if(person.status!=="active")throw new ApiError(409,person.name+" was removed. Let them back in on the Students page first.");
   if(person.writing)throw new ApiError(409,person.name+" is writing an exam right now.");
   await sql`UPDATE app_users SET role='admin' WHERE auth_user_id=${person.id}::uuid`;
   await audit(admin.id,"admin.added","admin",person.id,{email});
   return res.status(200).json({data:{name:person.name}});
  }
  if(req.method==="DELETE"){
   const id=uuidValue(req.query?.id,"Admin ID");
   // Nobody can remove themselves, so there is always at least one admin.
   if(id.toLowerCase()===admin.id.toLowerCase())throw new ApiError(409,"You can't remove yourself. Ask another admin to do it.");
   const rows=await sql`UPDATE app_users SET role='student' WHERE auth_user_id=${id}::uuid AND role='admin' RETURNING auth_user_id`;
   if(!rows.length)throw new ApiError(404,"Admin not found.");
   await audit(admin.id,"admin.removed","admin",id);
   return res.status(200).json({ok:true});
  }
  return sendMethodNotAllowed(res,["GET","POST","DELETE"]);
 }catch(error){return sendError(res,error);}
}
