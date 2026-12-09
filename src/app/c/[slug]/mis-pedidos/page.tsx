import Link from "next/link";
import { notFound } from "next/navigation";
import { listOrdersForCustomer } from "@/core/orders";
import { withBusiness } from "@/lib/db";
import { ESTADO_ENTREGA, fechaRelativa, localNow, mxn, ventana } from "@/lib/format";
import { businessFromSlug, currentCustomerId } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function MyOrders({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const business = await businessFromSlug(slug);
  if (!business) notFound();
  const customerId = await currentCustomerId(business);
  if (!customerId) {
    return (
      <main className="wrap stack">
        <h1>Mis pedidos</h1>
        <p className="muted">Este celular no tiene tu acceso privado. Ábrelo desde el enlace que recibiste o pide al negocio que te lo reenvíe.</p>
        <Link className="btn" href={`/c/${slug}`}>Volver</Link>
      </main>
    );
  }
  const today = localNow(business.timezone).date;
  const orders = await withBusiness(business.id, (tx) => listOrdersForCustomer(tx, customerId, 20));
  return (
    <main className="wrap stack">
      <a href={`/c/${slug}`} className="small">← {business.name}</a>
      <h1>Mis pedidos</h1>
      {orders.map((o) => (
        <Link key={o.id} href={`/c/${slug}/pedido/${o.folio}`} className="card" style={{ display: "block", textDecoration: "none", color: "inherit" }}>
          <div className="row between"><strong>{o.folio}</strong><span className="badge">{ESTADO_ENTREGA[o.delivery_status]}</span></div>
          <div className="small muted">{fechaRelativa(o.delivery_date, today)}, {ventana(o.window_start, o.window_end)} · {o.units} pza · {mxn(o.total_cents)}</div>
        </Link>
      ))}
      <Link className="btn" href={`/c/${slug}/pedir?modo=ahora`}>Repetir pedido</Link>
    </main>
  );
}
