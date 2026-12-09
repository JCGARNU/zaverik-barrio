import { NextResponse, type NextRequest } from "next/server";
import { firstAvailableSlot, listSlots } from "@/core/availability";
import { DomainError } from "@/core/errors";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug } from "@/lib/session";

// GET /api/c/:slug/slots?neighborhoodId=...&units=2[&first=1]
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const sp = req.nextUrl.searchParams;
    const neighborhoodId = sp.get("neighborhoodId") ?? "";
    const units = Math.max(1, Number(sp.get("units") ?? 1) || 1);
    if (!/^[0-9a-f-]{36}$/.test(neighborhoodId)) throw new DomainError("invalid_input", "Elige tu colonia.");
    const data = await withBusiness(business.id, async (tx) => {
      const { rows } = await tx.query("SELECT 1 FROM neighborhoods WHERE id = $1 AND active", [neighborhoodId]);
      if (!rows[0]) throw new DomainError("no_coverage", "Por ahora no entregamos en esa colonia.");
      if (sp.get("first")) return { first: await firstAvailableSlot(tx, business, neighborhoodId, units) };
      return { slots: await listSlots(tx, business, { neighborhoodId, units }) };
    });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
