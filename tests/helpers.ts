import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { seed } from "../scripts/seed";
import { getBusinessBySlug, type Business } from "@/core/business";
import { withPublic } from "@/lib/db";

/** Reinicia la base de pruebas, aplica migraciones y carga la demo. */
export async function resetDb() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE");
  await client.query("CREATE SCHEMA public");
  const dir = join(process.cwd(), "db", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await client.query(readFileSync(join(dir, f), "utf8"));
  }
  const ids = await seed(client);
  await client.end();
  return ids;
}

export async function admin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try { return await fn(client); } finally { await client.end(); }
}

export function loadBusiness(slug: string): Promise<Business> {
  return withPublic(async (tx) => (await getBusinessBySlug(tx, slug))!);
}

let n = 0;
export const key = () => `test-${Date.now()}-${++n}-${Math.random().toString(36).slice(2)}`;
