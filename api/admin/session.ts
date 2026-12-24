import { requireAdmin, sendError, sendMethodNotAllowed } from "../../server/admin.js";
export default async function handler(req:any,res:any) {
  try {
    if(req.method!=="GET") return sendMethodNotAllowed(res,["GET"]);
    const admin=await requireAdmin(req);
    return res.status(200).json({data:{user:admin,role:"admin"}});
  } catch(error) { return sendError(res,error); }
}