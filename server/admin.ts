import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type RequestLike = { headers: Record<string, string | string[] | undefined> };
let remoteKeys: ReturnType<typeof createRemoteJWKSet> | undefined;
let remoteKeysUrl: string | undefined;

export function database() {
  if (!process.env.DATABASE_URL) throw new ApiError(503, "Database connection is not configured.");
  return neon(process.env.DATABASE_URL);
}
function bearer(request: RequestLike) {
  const raw = request.headers.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new ApiError(401, "Sign in to continue.");
  return match[1];
}
async function verifiedPayload(request: RequestLike): Promise<JWTPayload> {
  const url = process.env.NEON_AUTH_JWKS_URL;
  if (!url) throw new ApiError(503, "Authentication verification is not configured.");
  if (!remoteKeys || remoteKeysUrl !== url) { remoteKeys = createRemoteJWKSet(new URL(url)); remoteKeysUrl = url; }
  try {
    const origin = new URL(url).origin;
    const { payload } = await jwtVerify(bearer(request), remoteKeys, { algorithms: ["EdDSA"], issuer: origin, audience: origin });
    if (!payload.sub) throw new ApiError(401, "The sign-in token has no user identity.");
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, "Your session is invalid or expired. Sign in again.");
  }
}
export type Account = { id:string; email:string; name:string; role:"admin"|"student"; school:string|null };

// Works out who is signed in. A verified person who registers for the first time becomes a student;
// the role always comes from the database, never from the browser.
export async function requireAccount(request: RequestLike): Promise<Account> {
  const payload = await verifiedPayload(request);
  const userId = String(payload.sub);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) throw new ApiError(401, "Invalid user identity.");
  const sql = database();
  const load = async () => (await sql`
    SELECT u.name,u.email,u."emailVerified",p.role::text AS role,p.account_status::text AS account_status,p.full_name,p.school
    FROM neon_auth."user" u LEFT JOIN app_users p ON p.auth_user_id=u.id
    WHERE u.id=${userId}::uuid LIMIT 1
  `)[0] as { name:string; email:string; emailVerified:boolean; role:string|null; account_status:string|null; full_name:string|null; school:string|null } | undefined;
  let user = await load();
  if (!user) throw new ApiError(401, "The authenticated user no longer exists.");
  if (!user.emailVerified) throw new ApiError(403, "Confirm your email address first.");
  if (!user.role) {
    // The first administrator is bootstrapped only from one email-verified allowlisted identity.
    const bootstrapEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
    const isBootstrap = Boolean(bootstrapEmail) && user.email.toLowerCase() === bootstrapEmail;
    const name = user.name?.trim() || user.email.split("@")[0];
    await sql`
      INSERT INTO app_users (auth_user_id,role,full_name,account_status)
      SELECT ${userId}::uuid,
        CASE WHEN ${isBootstrap} AND NOT EXISTS(SELECT 1 FROM app_users WHERE role='admin' AND account_status='active')
          THEN 'admin' ELSE 'student' END::hots_user_role,
        ${name.slice(0,180)},'active'
      ON CONFLICT (auth_user_id) DO NOTHING
    `;
    user = await load();
  }
  if (!user?.role || user.account_status !== "active") throw new ApiError(403, "This account has been blocked. Speak to the seminary if this is a mistake.");
  return { id:userId, email:user.email, name:user.full_name || user.name || user.email, role:user.role==="admin"?"admin":"student", school:user.school };
}
export async function requireAdmin(request: RequestLike) {
  const account = await requireAccount(request);
  if (account.role !== "admin") throw new ApiError(403, "This account does not have administrator access.");
  return account;
}
export async function requireStudent(request: RequestLike) {
  const account = await requireAccount(request);
  if (account.role !== "student") throw new ApiError(403, "Sign in with a student account to take an exam.");
  return account;
}
export const SCHOOLS=["certificate","diploma","bachelor"];
/** One of the three schools, or null when "all" is allowed and chosen. */
export function schoolValue(value:unknown,allowAll=false):string|null {
  if(allowAll&&value==="all") return null;
  if(typeof value!=="string"||!SCHOOLS.includes(value)) throw new ApiError(400,"Choose a school.");
  return value;
}
export function uuidValue(value:unknown,label:string) {
  const text=stringValue(value,label,64);
  if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text)) throw new ApiError(400,label+" is not valid.");
  return text;
}
// Exam times are Lagos times. A time without a zone would otherwise be read as UTC and open an hour late.
export function lagosDate(value:unknown,label:string) {
  let text=stringValue(value,label,40);
  if(!/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) text+=(text.length===16?":00":"")+"+01:00";
  const date=new Date(text);
  if(Number.isNaN(date.getTime())) throw new ApiError(400,label+" is not a valid date and time.");
  return date;
}
export function parseBody(request: { body?: unknown }): Record<string,unknown> {
  if (request.body && typeof request.body === "object" && !Array.isArray(request.body)) return request.body as Record<string,unknown>;
  if (typeof request.body === "string") {
    try { const value:unknown=JSON.parse(request.body); if (value && typeof value==="object" && !Array.isArray(value)) return value as Record<string,unknown>; }
    catch { throw new ApiError(400,"Request body must be valid JSON."); }
  }
  throw new ApiError(400,"A JSON request body is required.");
}
export function sendError(res:any,error:unknown) {
  if(!(error instanceof ApiError))console.error(error);
  const failure=error instanceof ApiError?error:new ApiError(500,"The request could not be completed.");
  return res.status(failure.status).json({error:failure.message});
}
export function sendMethodNotAllowed(res:any,allowed:string[]) { return res.status(405).json({error:"Method not allowed.",allowed}); }
export async function audit(actor:string,action:string,entity:string,id:string|null,details:Record<string,unknown>={}) {
  const sql=database();
  await sql`
    INSERT INTO audit_logs (actor_id,action,entity_type,entity_id,details)
    VALUES (${actor}::uuid,${action},${entity},${id}::uuid,${JSON.stringify(details)}::jsonb)
  `;
}
export function stringValue(value:unknown,label:string,max=500) {
  if(typeof value!=="string"||!value.trim()||value.trim().length>max) throw new ApiError(400,label+" is required and must be "+max+" characters or fewer.");
  return value.trim();
}
export function numberValue(value:unknown,label:string,min=0,max=100000) {
  const parsed=Number(value);
  if(!Number.isFinite(parsed)||parsed<min||parsed>max) throw new ApiError(400,label+" must be between "+min+" and "+max+".");
  return parsed;
}