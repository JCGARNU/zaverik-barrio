import { NextResponse, type NextRequest } from "next/server";
import { customerFromToken } from "@/core/customers";
import { getOrderByFolio, verifyOrderAccessToken } from "@/core/orders";
import { customerCookie, orderCookie } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { COOKIE_OPTS } from "@/lib/http";
import { businessFromSlug } from "@/lib/session";

// Enlace privado: /c/:slug/acceso?o=FOLIO&k=TOKEN (un pedido) o ?t=TOKEN (liga personal o etiqueta del garrafón).
// Guarda el acceso en este celular y redirige sin dejar el token en la barra de direcciones.
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const home = new URL(`/c/${slug}`, req.url);
  const business = await businessFromSlug(slug);
  if (!business) return NextResponse.redirect(new URL("/", req.url));

  const folio = (sp.get("o") ?? "").toUpperCase();
  const k = sp.get("k");
  if (folio && k) {
    const order = await withBusiness(business.id, (tx) => getOrderByFolio(tx, folio));
    if (order && verifyOrderAccessToken(order.id, k)) {
      const res = NextResponse.redirect(new URL(`/c/${slug}/pedido/${folio}`, req.url));
      res.cookies.set(orderCookie(slug, folio), k, COOKIE_OPTS);
      return res;
    }
    return NextResponse.redirect(home);
  }
  const t = sp.get("t");
  if (t) {
    const customerId = await withBusiness(business.id, (tx) => customerFromToken(tx, t));
    if (customerId) {
      const src = sp.get("src") === "etiqueta" ? "etiqueta" : "liga";
      const res = NextResponse.redirect(new URL(`/c/${slug}?src=${src}`, req.url));
      res.cookies.set(customerCookie(slug), t, COOKIE_OPTS);
      return res;
    }
  }
  return NextResponse.redirect(home);
}
