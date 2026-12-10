import { listUnassigned } from "@/core/team";
import OrderAssign from "@/components/order-assign";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { fechaRelativa, localNow, mxn, PAGO, ventana } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Pending() {
  const { session, business } = await requireStaff();
  const today = localNow(business.timezone).date;
  const { orders, drivers } = await withBusiness(business.id, async (tx) => ({
    orders: await listUnassigned(tx, today, 7),
    drivers: (await tx.query("SELECT id, name FROM app_users WHERE role = 'driver' AND active ORDER BY name")).rows,
  }));
  const dates = [...new Set(orders.map((o) => o.delivery_date))];

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="pendientes"
        sub={orders.length ? `${orders.length} pedidos sin repartidor. Toca un nombre para asignarlo.` : "Todos los pedidos tienen repartidor"} />
      <main className="wrap wide">
        {orders.length === 0 && <div className="card muted center">No hay pedidos pendientes de asignar. 👍</div>}
        {dates.map((date) => (
          <section key={date}>
            <div className="section-title">{fechaRelativa(date, today)}</div>
            {orders.filter((o) => o.delivery_date === date).map((o) => (
              <div key={o.id} className="stop" data-folio={o.folio}>
                <div className="row between">
                  <span className="small muted mono">{o.folio} · {ventana(o.window_start, o.window_end)}</span>
                  <strong className="mono">{mxn(o.total_cents)}</strong>
                </div>
                <div className="addr">{o.street} {o.ext_number}</div>
                <div className="small muted">{o.neighborhood} · {o.customer_name}</div>
                <div className="small">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} · {PAGO[o.payment_method]}</div>
                <OrderAssign orderId={o.id} drivers={drivers} current={null} suggested={o.suggested_driver_id} />
              </div>
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}
