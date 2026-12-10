import Link from "next/link";
import { listDrivers } from "@/core/team";
import { listOrdersForDate } from "@/core/orders";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { localNow, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Delivery() {
  const { session, business } = await requireStaff();
  const today = localNow(business.timezone).date;
  const { drivers, orders } = await withBusiness(business.id, async (tx) => ({
    drivers: (await listDrivers(tx, today)).filter((d) => d.active),
    orders: await listOrdersForDate(tx, today),
  }));
  const onWay = orders.filter((o) => o.delivery_status === "out_for_delivery");
  const free = orders.filter((o) => o.delivery_status === "scheduled").length;

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="reparto" sub={`${onWay.length} en camino ahora`} />
      <main className="wrap wide">
        {free > 0 && <Link href="/panel/pendientes" className="alert" style={{ display: "block" }}>{free} pedidos de hoy sin repartidor. Toca aquí para asignarlos.</Link>}
        <div className="grid2">
          {drivers.map((d) => {
            const total = d.today.assigned + d.today.delivered;
            const mineOnWay = onWay.filter((o) => o.driver_id === d.id);
            return (
              <div key={d.id} className="card">
                <div className="row between"><h2 style={{ margin: 0 }}>{d.name}</h2><span className="small muted">{d.neighborhoods.map((n) => n.name).join(", ") || "Sin colonias"}</span></div>
                <div className="bar" style={{ marginTop: 10 }} aria-label={`${d.today.delivered} de ${total} entregados`}>
                  <span style={{ width: `${total ? Math.round((d.today.delivered / total) * 100) : 0}%` }} />
                </div>
                <div className="small" style={{ marginTop: 6 }}>{d.today.delivered} de {total} entregados · {d.today.units} garrafones · {mxn(d.today.cashCents)} en efectivo</div>
                {mineOnWay.map((o) => <div key={o.id} className="small" style={{ color: "var(--brand)", marginTop: 4 }}>En camino a {o.customer_name} · {o.street} {o.ext_number}</div>)}
                {d.phone && <a className="btn sm wa" style={{ marginTop: 10 }} href={`https://wa.me/52${d.phone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              </div>
            );
          })}
          {drivers.length === 0 && <div className="card muted">No hay repartidores activos. <Link href="/panel/repartidores">Da de alta uno</Link>.</div>}
        </div>
      </main>
    </div>
  );
}
