import { audit,database,parseBody,requireAdmin,sendError,sendMethodNotAllowed,stringValue,numberValue } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  const admin=await requireAdmin(req),sql=database();
  if(req.method==="GET"){
   const [row]=await sql`
    SELECT admin_display_name AS "adminDisplayName",default_questions_per_exam AS "defaultQuestions",
     default_total_score AS "defaultTotal",default_pass_score AS "defaultPass",default_duration_minutes AS "defaultDuration",
     default_max_attempts AS "defaultAttempts",default_score_mode::text AS "scoreMode",
     default_randomise_questions AS randomise,default_shuffle_options AS shuffle,
     default_allow_backtracking AS backtracking,default_show_result_immediately AS "showResultImmediately"
    FROM platform_settings WHERE id=1
   `;
   return res.status(200).json({data:row});
  }
  if(req.method==="PATCH"){
   const body=parseBody(req);
   const displayName=stringValue(body.adminDisplayName,"Administrator display name",80);
   const questions=numberValue(body.defaultQuestions,"Default questions",1,500);
   const total=numberValue(body.defaultTotal,"Default total score",1,100000);
   const pass=numberValue(body.defaultPass,"Default pass score",0,total);
   const duration=numberValue(body.defaultDuration,"Default duration",1,600);
   const attempts=numberValue(body.defaultAttempts,"Default attempts",1,10);
   const scoreMode=body.scoreMode==="direct"?"direct":"normalise";
   const randomise=body.randomise!==false,shuffle=body.shuffle!==false,backtracking=body.backtracking!==false,showResult=body.showResultImmediately===true;
   const [saved]=await sql`
    INSERT INTO platform_settings(id,admin_display_name,default_questions_per_exam,default_total_score,default_pass_score,
     default_duration_minutes,default_max_attempts,default_score_mode,default_randomise_questions,default_shuffle_options,
     default_allow_backtracking,default_show_result_immediately,updated_by,updated_at)
    VALUES(1,${displayName},${questions},${total},${pass},${duration},${attempts},${scoreMode}::hots_score_mode,
     ${randomise},${shuffle},${backtracking},${showResult},${admin.id}::uuid,now())
    ON CONFLICT(id) DO UPDATE SET admin_display_name=EXCLUDED.admin_display_name,
     default_questions_per_exam=EXCLUDED.default_questions_per_exam,default_total_score=EXCLUDED.default_total_score,
     default_pass_score=EXCLUDED.default_pass_score,default_duration_minutes=EXCLUDED.default_duration_minutes,
     default_max_attempts=EXCLUDED.default_max_attempts,default_score_mode=EXCLUDED.default_score_mode,
     default_randomise_questions=EXCLUDED.default_randomise_questions,default_shuffle_options=EXCLUDED.default_shuffle_options,
     default_allow_backtracking=EXCLUDED.default_allow_backtracking,default_show_result_immediately=EXCLUDED.default_show_result_immediately,
     updated_by=EXCLUDED.updated_by,updated_at=now()
    RETURNING admin_display_name AS "adminDisplayName",default_questions_per_exam AS "defaultQuestions",
     default_total_score AS "defaultTotal",default_pass_score AS "defaultPass",default_duration_minutes AS "defaultDuration",
     default_max_attempts AS "defaultAttempts",default_score_mode::text AS "scoreMode",
     default_randomise_questions AS randomise,default_shuffle_options AS shuffle,
     default_allow_backtracking AS backtracking,default_show_result_immediately AS "showResultImmediately"
   `;
   await audit(admin.id,"platform.settings_updated","platform_settings",null,{adminDisplayName:displayName,defaultQuestions:questions});
   return res.status(200).json({data:saved});
  }
  return sendMethodNotAllowed(res,["GET","PATCH"]);
 }catch(error){return sendError(res,error);}
}
