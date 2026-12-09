import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DomainError } from "@/core/errors";
import { confirmOrder } from "@/core/orders";
import { customerCookie, orderCookie } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { COOKIE_OPTS, errorResponse } from "@/lib/http";
import { businessFromSlug } from "@/lib/session";

// POST /api/c/:slug/orders — confirma el pedido del cliente (web). Repetir con la misma
// idempotencyKey devuelve el mismo folio.
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const body = await req.json();
    const jar = await cookies();
    const res = await withBusiness(business.id, (tx) => confirmOrder(tx, business, {
      idempotencyKey: String(body.idempotencyKey ?? ""),
      customerToken: jar.get(customerCookie(slug))?.value ?? null,
      customer: body.customer,
      addressId: body.addressId || undefined,
      address: body.address,
      items: body.items ?? [],
      emptiesReturned: Number(body.emptiesReturned ?? 0),
      slotId: String(body.slotId ?? ""),
      paymentMethod: body.paymentMethod,
      channel: "web",
      source: typeof body.source === "string" ? body.source : undefined,
      privacyAccepted: !!body.privacyAccepted,
      expectedTotalCents: typeof body.expectedTotalCents === "number" ? body.expectedTotalCents : undefined,
      actor: { type: "customer" },
    }));
    const out = NextResponse.json({
      folio: res.order.folio, replayed: res.replayed,
      url: `/c/${slug}/pedido/${res.order.folio}`,
      privateUrl: `/c/${slug}/acceso?o=${res.order.folio}&k=${res.orderToken}`,
    });
    out.cookies.set(orderCookie(slug, res.order.folio), res.orderToken, COOKIE_OPTS);
    if (res.customerToken) out.cookies.set(customerCookie(slug), res.customerToken, COOKIE_OPTS);
    return out;
  } catch (e) {
    return errorResponse(e);
  }
}
