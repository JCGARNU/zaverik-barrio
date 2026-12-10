import { readFile } from "node:fs/promises";
import path from "node:path";

/** Colonias reales de un código postal según el catálogo oficial de SEPOMEX (data/sepomex). */
export type PostalInfo = {
  cp: string; municipality: string; state: string; city: string;
  settlements: { name: string; kind: string }[];
};

type Raw = Record<string, { m: string; e: string; c: string; s: [string, string][] }>;
const cache = new Map<string, Raw>();

async function load(prefix: string): Promise<Raw | null> {
  if (cache.has(prefix)) return cache.get(prefix)!;
  try {
    const file = path.join(process.cwd(), "data", "sepomex", `${prefix}.json`);
    const raw = JSON.parse(await readFile(file, "utf8")) as Raw;
    cache.set(prefix, raw);
    return raw;
  } catch {
    return null;
  }
}

export async function lookupPostalCode(cp: string): Promise<PostalInfo | null> {
  if (!/^[0-9]{5}$/.test(cp)) return null;
  const e = (await load(cp.slice(0, 2)))?.[cp];
  if (!e) return null;
  return { cp, municipality: e.m, state: e.e, city: e.c, settlements: e.s.map(([name, kind]) => ({ name, kind })) };
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Busca el nombre oficial de una colonia dentro de su código postal (ignora acentos y mayúsculas). */
export async function findSettlement(cp: string, name: string): Promise<{ info: PostalInfo; name: string; kind: string } | null> {
  const info = await lookupPostalCode(cp);
  if (!info) return null;
  const s = info.settlements.find((x) => fold(x.name) === fold(name));
  return s ? { info, name: s.name, kind: s.kind } : null;
}
