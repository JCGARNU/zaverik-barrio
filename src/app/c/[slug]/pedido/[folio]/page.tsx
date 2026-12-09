import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { customerFromToken } from "@/core/customers";
import { customerCanChange, getOrderByFolio, verifyOrderAccessToken } from "@/core/orders";
import { customerCookie, orderCookie } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { ESTADO_ENTREGA, ESTADO_PAGO, fechaRelativa, localNow, mxn, PAGO, ventana } from "@/lib/format";
import { businessFromSlug } from "@/lib/session";
import CancelButton from "./cancel";
import CopyLink from "./copy";

export const dynamic = "force-dynamic";

export default async function OrderStatus({ params, searchParams }: {
  params: Promise<{ slug: string; folio: string }>; searchParams: Promise<{ nuevo?: string }>;
}) {
  const { slug, folio } = await params;
  const { nuevo } = await searchParams;
  const business = await businessFromSlug(slug);
  if (!business) notFound();
  const jar = await cookies();
  const orderToken = jar.get(orderCookie(slug, folio.toUpperCase()))?.value;

  const order = await withBusiness(business.id, async (tx) => {
    const o = await getOrderByFolio(tx, folio);
    if (!o) return null;
    const customerId = await customerFromToken(tx, jar.get(customerCookie(slug))?.value);
    // Acceso privado: dueño del historial o poseedor del enlace de este pedido.
    return customerId === o.customer_id || verifyOrderAccessToken(o.id, orderToken) ? o : null;
  });

  if (!order) {
    return (
      <main className="wrap stack">
        <h1>Pedido privado</h1>
        <p className="muted">Para ver un pedido necesitas abrirlo desde el enlace privado que recibiste al confirmarlo.</p>
        {business.phone && <p>¿Dudas? Llama al <a href={`tel:${business.phone}`}>{business.phone}</a>.</p>}
        <Link className="btn" href={`/c/${slug}`}>Ir a {business.name}</Link>
      </main>
    );
  }

  const today = localNow(business.timezone).date;
  const canChange = customerCanChange(order, business);
  const privateUrl = `/c/${slug}/acceso?o=${order.folio}&k=${orderToken ?? ""}`;
  const st = order.delivery_status;

  return (
    <main className="wrap stack">
      <a href={`/c/${slug}`} className="small">← {business.name}</a>
      {nuevo && st !== "cancelled" && <div className="alert ok"><strong>¡Listo! Tu pedido quedó programado.</strong></div>}
      <div className="card center">
        <div className="muted">Folio</div>
        <div className="folio">{order.folio}</div>
        <span className={`badge ${st === "cancelled" || st === "failed" ? "bad" : st === "delivered" ? "ok" : "brand"}`}>{ESTADO_ENTREGA[st]}</span>
      </div>

      <div className="card stack">
        <div><div className="muted small">Entrega</div><strong>{fechaRelativa(order.delivery_date, today)}</strong><br />de {ventana(order.window_start, order.window_end)}</div>
        <div><div className="muted small">Domicilio</div>{order.street} {order.ext_number}, {order.neighborhood}{order.refs ? <><br /><span className="small muted">{order.refs}</span></> : null}</div>
      </div>

      <div className="card">
        <table className="sum"><tbody>
          {order.items.map((i) => <tr key={i.product_id}><td>{i.qty} × {i.name}</td><td>{mxn(i.unit_price_cents * i.qty)}</td></tr>)}
          <tr><td>Envío</td><td>{order.delivery_fee_cents ? mxn(order.delivery_fee_cents) : "Gratis"}</td></tr>
          {order.deposit_cents > 0 && <tr><td>Depósito por envase</td><td>{mxn(order.deposit_cents)}</td></tr>}
          <tr className="total"><td>Total</td><td>{mxn(order.total_cents)}</td></tr>
        </tbody></table>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Envases que entregas: {order.empties_expected} · {PAGO[order.payment_method]} · {ESTADO_PAGO[order.payment_status]}
        </p>
      </div>

      {st === "out_for_delivery" && <div className="alert">Tu pedido ya salió a reparto. Para cualquier cambio, llama al negocio.</div>}
      {orderToken && st !== "cancelled" && <CopyLink path={privateUrl} />}
      {canChange && <CancelButton slug={slug} folio={order.folio} />}
      {!canChange && ["scheduled", "assigned"].includes(st) && business.phone && (
        <p className="small muted center">Para cambios de último momento llama al <a href={`tel:${business.phone}`}>{business.phone}</a>.</p>
      )}
      <Link className="btn secondary" href={`/c/${slug}/pedir?modo=ahora`}>Hacer otro pedido</Link>
    </main>
  );
}
