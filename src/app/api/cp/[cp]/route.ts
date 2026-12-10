import { lookupPostalCode } from "@/core/postal";

/** Colonias reales de un código postal (catálogo público de SEPOMEX). */
export async function GET(_req: Request, { params }: { params: Promise<{ cp: string }> }) {
  const { cp } = await params;
  const info = await lookupPostalCode(cp);
  if (!info) return Response.json({ error: { code: "not_found", message: "Ese código postal no existe. Revísalo." } }, { status: 404 });
  return Response.json(info, { headers: { "cache-control": "public, max-age=86400, s-maxage=604800" } });
}
