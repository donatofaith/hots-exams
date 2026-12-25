// Passes login requests on to Neon Auth from the site's own address.
// iPhones block login cookies that come from another address, so students there could not stay logged in.
const ALLOWED = new Set(["get-session", "token", "sign-in/email", "sign-up/email", "sign-out",
  "email-otp/send-verification-otp", "email-otp/verify-email", "email-otp/reset-password"]);

async function relay(request: Request) {
  const base = process.env.NEON_AUTH_JWKS_URL?.replace(/\/\.well-known\/jwks\.json$/, "");
  if (!base) return Response.json({ message: "Login is not configured." }, { status: 503 });
  const url = new URL(request.url, "https://site.invalid");
  const path = url.searchParams.get("path") ?? url.pathname.replace(/^\/neon-auth\//, "");
  if (!ALLOWED.has(path)) return Response.json({ message: "Not found." }, { status: 404 });
  url.searchParams.delete("path");

  const headers = new Headers({ "x-neon-auth-middleware": "true" });
  for (const name of ["user-agent", "content-type", "referer", "x-neon-client-info", "x-forwarded-for"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("origin", request.headers.get("origin") ?? "https://" + (request.headers.get("x-forwarded-host") ?? request.headers.get("host")));
  headers.set("cookie", (request.headers.get("cookie") ?? "").split(/;\s*/).filter((c) => c.startsWith("__Secure-neon-auth")).join("; "));

  let answer: Response;
  try {
    answer = await fetch(base + "/" + path + (url.searchParams.size ? "?" + url.searchParams : ""), {
      method: request.method, headers, redirect: "manual", signal: AbortSignal.timeout(20_000),
      body: request.method === "POST" ? await request.text() : undefined,
    });
  } catch { return Response.json({ message: "Login is not reachable right now. Try again." }, { status: 502 }); }

  const out = new Headers({ "cache-control": "no-store" });
  for (const name of ["content-type", "set-auth-jwt", "retry-after"]) {
    const value = answer.headers.get(name);
    if (value) out.set(name, value);
  }
  // Tie each cookie to this site only.
  for (const cookie of answer.headers.getSetCookie()) out.append("set-cookie", cookie
    .split(/;\s*/).filter((part) => !/^(domain=|samesite=|partitioned$|secure$)/i.test(part)).join("; ") + "; Secure; SameSite=Lax");
  return new Response(answer.body, { status: answer.status, headers: out });
}
export const GET = relay;
export const POST = relay;
