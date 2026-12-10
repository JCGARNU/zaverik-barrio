import { listOrdersForDate } from "@/core/orders";
import OrderAssign from "@/components/order-assign";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { ESTADO_ENTREGA, localNow, mxn, PAGO, ventana } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

const tone: Record<string, string> = { delivered: "ok", partial: "warn", failed: "bad", cancelled: "bad", out_for_delivery: "brand", scheduled: "warn", assigned: "" };
const GROUPS: { key: string; label: string; st: string[] }[] = [
  { key: "pend", label: "Sin repartidor", st: ["scheduled"] },
  { key: "asig", label: "Asignados", st: ["assigned"] },
  { key: "camino", label: "En camino", st: ["out_for_delivery"] },
  { key: "ok", label: "Entregados", st: ["delivered", "partial"] },
  { key: "bad", label: "No entregados o cancelados", st: ["failed", "cancelled"] },
];

export default async function Today() {
  const { session, business } = await requireStaff();
  const today = localNow(business.timezone).date;
  const { orders, drivers } = await withBusiness(business.id, async (tx) => ({
    orders: await listOrdersForDate(tx, today),
    drivers: (await tx.query("SELECT id, name FROM app_users WHERE role = 'driver' AND active ORDER BY name")).rows,
  }));
  const active = orders.filter((o) => o.delivery_status !== "cancelled");
  const units = active.reduce((a, o) => a + o.units, 0);

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="hoy" sub={`${active.length} pedidos · ${units} garrafones`} />
      <main className="wrap wide">
        {orders.length === 0 && <div className="card muted center">Hoy no hay pedidos todavía.</div>}
        {GROUPS.map((g) => {
          const list = orders.filter((o) => g.st.includes(o.delivery_status));
          if (!list.length) return null;
          return (
            <section key={g.key}>
              <div className="section-title">{g.label} ({list.length})</div>
              <div className="grid2">
                {list.map((o) => (
                  <div key={o.id} className="stop" data-folio={o.folio}>
                    <div className="row between">
                      <span className="small muted mono">{o.folio} · {ventana(o.window_start, o.window_end)}</span>
                      <span className={`badge ${tone[o.delivery_status] ?? ""}`}>{ESTADO_ENTREGA[o.delivery_status]}</span>
                    </div>
                    <div className="addr">{o.customer_name}</div>
                    <div className="small muted">{o.street} {o.ext_number} · {o.neighborhood}</div>
                    <div className="small">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} · {PAGO[o.payment_method]} · <b>{mxn(o.total_cents)}</b></div>
                    {o.driver_name && <div className="small muted">Repartidor: {o.driver_name}</div>}
                    {["scheduled", "assigned"].includes(o.delivery_status) && <OrderAssign orderId={o.id} drivers={drivers} current={o.driver_id} />}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
