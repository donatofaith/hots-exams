import { database,requireAdmin,sendError,sendMethodNotAllowed } from "../../server/admin.js";
export default async function handler(req:any,res:any){
 try{
  await requireAdmin(req);if(req.method!=="GET")return sendMethodNotAllowed(res,["GET"]);
  const sql=database();
  const [courses,questions,upcoming,activeAttempts,completedAttempts,flagged]=await Promise.all([
   sql` SELECT count(*)::int AS count FROM courses WHERE is_active=true `,
   sql` SELECT count(*)::int AS count FROM questions WHERE is_active=true `,
   sql` SELECT count(*)::int AS count FROM exams WHERE status IN ('draft','scheduled','published') AND (closes_at IS NULL OR closes_at>now()) `,
   sql` SELECT count(*)::int AS count FROM exam_attempts WHERE status='in_progress' `,
   sql` SELECT count(*)::int AS count FROM exam_attempts WHERE status IN ('submitted','auto_submitted','approved','released') `,
   sql` SELECT count(*)::int AS count FROM invigilation_events WHERE severity IN ('warning','critical') AND reviewed_at IS NULL `
  ]);
  const [recentExams,courseCounts]=await Promise.all([
   sql`
    SELECT e.id,e.title,c.code AS course,e.opens_at AS opens,e.closes_at AS closes,e.duration_seconds/60 AS duration,
     e.questions_per_attempt AS count,e.total_score AS total,e.status::text AS status
    FROM exams e JOIN courses c ON c.id=e.course_id ORDER BY e.created_at DESC LIMIT 5
   `,
   sql`
    SELECT c.code,c.title AS name,(SELECT count(*)::int FROM questions q WHERE q.course_id=c.id AND q.is_active=true) AS questions
    FROM courses c WHERE c.is_active=true ORDER BY questions DESC,c.code LIMIT 6
   `
  ]);
  return res.status(200).json({data:{courses:courses[0].count,questions:questions[0].count,upcoming:upcoming[0].count,
   activeAttempts:activeAttempts[0].count,completedAttempts:completedAttempts[0].count,flaggedEvents:flagged[0].count,recentExams,courseCounts}});
 }catch(error){return sendError(res,error);}
}