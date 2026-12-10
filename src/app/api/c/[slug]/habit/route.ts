import { NextResponse } from "next/server";
import { DomainError } from "@/core/errors";
import { setHabit } from "@/core/registration";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug, currentCustomerId } from "@/lib/session";

// POST /api/c/:slug/habit — el cliente con acceso privado indica cada cuánto pide y cuántos garrafones.
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const customerId = await currentCustomerId(business);
    if (!customerId) throw new DomainError("not_allowed", "Abre tu liga personal para guardar esto.");
    const b = await req.json();
    await withBusiness(business.id, (tx) => setHabit(tx, customerId, {
      reorderDays: b.reorderDays ? Number(b.reorderDays) : null, usualUnits: b.usualUnits ? Number(b.usualUnits) : null, by: "customer",
    }));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
