import { NextResponse } from "next/server";
import { addCoverageRequest } from "@/core/coverage";
import { DomainError } from "@/core/errors";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug } from "@/lib/session";

// POST /api/c/:slug/coverage — un vecino pide que se entregue en su colonia (lista de espera).
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const b = await req.json();
    await withBusiness(business.id, (tx) => addCoverageRequest(tx, business, {
      phone: String(b.phone ?? ""), postalCode: b.postalCode ? String(b.postalCode) : null,
      colonia: String(b.colonia ?? ""), name: b.name ? String(b.name) : null,
    }));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
