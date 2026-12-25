import { authClient } from "./auth-client";

/** status 0 means the request never reached the server (no network). */
export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const offline = () => new RequestError(0, "No network. Check your connection and try again.");

async function token() {
  // The login library keeps the token in memory and only asks for a new one when it is about to expire.
  let result: Awaited<ReturnType<typeof authClient.getSession>>;
  try { result = await authClient.getSession(); } catch { throw offline(); }
  const value = result.data?.session?.token;
  if (value) return value;
  const status = (result.error as { status?: number } | null)?.status;
  if (result.error && status !== 401 && status !== 403) throw offline();
  throw new RequestError(401, "Your login has expired. Log in again.");
}

export async function request<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST", keepalive = false): Promise<T> {
  const bearer = await token();
  let response: Response;
  try {
    response = await fetch(path, {
      method, keepalive,
      headers: { Authorization: "Bearer " + bearer, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw offline(); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new RequestError(response.status, typeof payload.error === "string" ? payload.error : "Something went wrong. Try again.");
  return payload as T;
}
export const messageOf = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again.";
