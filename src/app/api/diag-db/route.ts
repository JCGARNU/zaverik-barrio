// TEMPORAL: prueba qué servidor del pooler de Supabase acepta la conexión. Se borra al terminar.
import pg from "pg";

export const dynamic = "force-dynamic";

export async function GET() {
  const base = new URL(process.env.DATABASE_URL ?? "postgres://x@x/x");
  const hosts = ["aws-0-us-east-1", "aws-1-us-east-1", "aws-2-us-east-1"].map((h) => `${h}.pooler.supabase.com`);
  const out: Record<string, string> = {};
  for (const host of hosts) {
    for (const port of ["6543", "5432"]) {
      const u = new URL(base.toString());
      u.hostname = host;
      u.port = port;
      const c = new pg.Client({ connectionString: u.toString(), connectionTimeoutMillis: 5000 });
      try {
        await c.connect();
        const r = await c.query("select current_user");
        out[`${host}:${port}`] = `OK ${r.rows[0].current_user}`;
      } catch (e) {
        out[`${host}:${port}`] = String((e as Error).message).slice(0, 120);
      } finally {
        await c.end().catch(() => {});
      }
    }
  }
  return Response.json({ configuredHost: base.hostname, out });
}
