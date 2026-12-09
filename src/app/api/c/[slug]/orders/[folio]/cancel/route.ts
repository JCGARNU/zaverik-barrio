import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { customerFromToken } from "@/core/customers";
import { DomainError } from "@/core/errors";
import { cancelOrder, getOrderByFolio, verifyOrderAccessToken } from "@/core/orders";
import { customerCookie, orderCookie } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug } from "@/lib/session";

// POST /api/c/:slug/orders/:folio/cancel  { reason? }
export async function POST(req: Request, ctx: { params: Promise<{ slug: string; folio: string }> }) {
  try {
    const { slug, folio } = await ctx.params;
    const business = await businessFromSlug(slug);
    if (!business) throw new DomainError("not_found", "Comercio no encontrado.");
    const body = await req.json().catch(() => ({}));
    const jar = await cookies();
    const order = await withBusiness(business.id, async (tx) => {
      const o = await getOrderByFolio(tx, folio);
      if (!o) throw new DomainError("not_found", "Pedido no encontrado.");
      const customerId = await customerFromToken(tx, jar.get(customerCookie(slug))?.value);
      const allowed = customerId === o.customer_id || verifyOrderAccessToken(o.id, jar.get(orderCookie(slug, o.folio))?.value);
      if (!allowed) throw new DomainError("not_found", "Pedido no encontrado.");
      return cancelOrder(tx, business, { orderId: o.id, actor: { type: "customer", id: customerId }, reason: body.reason });
    });
    return NextResponse.json({ folio: order.folio, status: order.delivery_status });
  } catch (e) {
    return errorResponse(e);
  }
}
