import { NextResponse } from "next/server";
import { DomainError } from "@/core/errors";
import { setHouseholdSize } from "@/core/water";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug, currentCustomerId } from "@/lib/session";

// POST /api/c/:slug/household — el cliente indica cuántas personas toman agua en su casa.
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const customerId = await currentCustomerId(business);
    if (!customerId) throw new DomainError("not_allowed", "Abre tu liga personal para guardar esto.");
    const b = await req.json();
    const n = b.people == null ? null : Number(b.people);
    if (n != null && !(n >= 1 && n <= 20)) throw new DomainError("invalid_input", "Elige de 1 a 20 personas.");
    await withBusiness(business.id, (tx) => setHouseholdSize(tx, customerId, n));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
