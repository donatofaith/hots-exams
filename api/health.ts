import { neon } from "@neondatabase/serverless";

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return Response.json({ status: "not_configured", database: "Neon" }, { status: 503 });
  }
  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql\`select 1 as ok\`;
    return Response.json({ status: "ok", database: "Neon Postgres" });
  } catch {
    return Response.json({ status: "unavailable", database: "Neon Postgres" }, { status: 503 });
  }
}