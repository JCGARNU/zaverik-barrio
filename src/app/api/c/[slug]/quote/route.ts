import { NextResponse } from "next/server";
import { DomainError } from "@/core/errors";
import { quote } from "@/core/quote";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug } from "@/lib/session";

// POST /api/c/:slug/quote  { neighborhoodId, items:[{productId, qty}], emptiesReturned }
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const body = await req.json();
    const q = await withBusiness(business.id, (tx) => quote(tx, business, {
      neighborhoodId: String(body.neighborhoodId ?? ""), items: body.items ?? [], emptiesReturned: Number(body.emptiesReturned ?? 0),
    }));
    return NextResponse.json({ quote: q });
  } catch (e) {
    return errorResponse(e);
  }
}
