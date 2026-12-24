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
export async function requireAdmin(request: RequestLike) {
  const payload = await verifiedPayload(request);
  const userId = String(payload.sub);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) throw new ApiError(401, "Invalid user identity.");
  const sql = database();
  const users = await sql`
    SELECT id, name, email, "emailVerified" FROM neon_auth."user"
    WHERE id = ${userId}::uuid LIMIT 1
  `;
  const user = users[0] as { id:string; name:string; email:string; emailVerified:boolean } | undefined;
  if (!user) throw new ApiError(401, "The authenticated user no longer exists.");
  let profiles = await sql`
    SELECT role::text AS role, account_status::text AS account_status
    FROM app_users WHERE auth_user_id = ${userId}::uuid LIMIT 1
  `;

  // The first administrator is bootstrapped only from one email-verified allowlisted identity.
  const bootstrapEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  if (!profiles.length && user.emailVerified && bootstrapEmail && user.email.toLowerCase() === bootstrapEmail) {
    const count = await sql` SELECT count(*)::int AS count FROM app_users WHERE role='admin' AND account_status='active' `;
    if (Number(count[0]?.count ?? 0) === 0) {
      await sql`
        INSERT INTO app_users (auth_user_id, role, full_name, account_status)
        VALUES (${userId}::uuid, 'admin', ${user.name || user.email.split("@")[0]}, 'active')
        ON CONFLICT (auth_user_id) DO NOTHING
      `;
      profiles = await sql`
        SELECT role::text AS role, account_status::text AS account_status
        FROM app_users WHERE auth_user_id = ${userId}::uuid LIMIT 1
      `;
    }
  }
  const profile = profiles[0] as { role:string; account_status:string } | undefined;
  if (!profile || profile.role !== "admin" || profile.account_status !== "active") throw new ApiError(403, "This account does not have administrator access.");
  return { id:userId, email:user.email, name:user.name || user.email };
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