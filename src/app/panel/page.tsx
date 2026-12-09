import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { calendarForDate, dashboardSummary } from "@/core/calendar";
import { SESSION_COOKIE } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { addDays, CANAL, ESTADO_ENTREGA, ESTADO_PAGO, fechaRelativa, localNow, mxn, PAGO, ventana } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import Refresher from "./refresher";

export const dynamic = "force-dynamic";

async function logout() {
  "use server";
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/panel/login");
}

const statusClass: Record<string, string> = {
  delivered: "ok", cancelled: "bad", failed: "bad", partial: "warn", out_for_delivery: "brand", assigned: "", scheduled: "warn",
};

export default async function Panel({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  const { session, business } = await requireStaff();
  const { fecha } = await searchParams;
  const today = localNow(business.timezone).date;
  const date = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : today;
  const { summary, cal } = await withBusiness(business.id, async (tx) => ({
    summary: await dashboardSummary(tx, today),
    cal: await calendarForDate(tx, business, date),
  }));
  const recent = Date.now() - 15 * 60_000;

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <header className="topbar noprint">
        <div className="wrap wide">
          <strong>{business.name}</strong>
          <div className="row small">
            <span>{session.name}</span>
            <Link href="/panel/qr">QR</Link>
            <form action={logout}><button className="btn sm ghost" style={{ color: "#fff" }}>Salir</button></form>
          </div>
        </div>
      </header>

      <main className="wrap wide">
        <div className="kpis">
          <div className="kpi"><div className="v">{summary.today}</div><div className="l">Pedidos de hoy</div></div>
          <div className="kpi"><div className="v">{summary.unassigned}</div><div className="l">Pendientes de asignar</div></div>
          <div className="kpi"><div className="v">{summary.onTheWay}</div><div className="l">En camino</div></div>
          <div className="kpi"><div className="v">{summary.incidents}</div><div className="l">Con incidencia</div></div>
          <div className="kpi"><div className="v">{summary.pendingPayments}</div><div className="l">Cobros pendientes · {mxn(summary.pendingPaymentsCents)}</div></div>
        </div>

        <div className="row between wrap-row" style={{ marginBottom: 12 }}>
          <div className="row">
            <Link className="btn sm secondary" href={`/panel?fecha=${addDays(date, -1)}`} aria-label="Día anterior">←</Link>
            <h2 style={{ margin: 0 }}>Calendario · {fechaRelativa(date, today)}</h2>
            <Link className="btn sm secondary" href={`/panel?fecha=${addDays(date, 1)}`} aria-label="Día siguiente">→</Link>
            {date !== today && <Link className="small" href="/panel">Hoy</Link>}
          </div>
          <div className="row">
            <span className="small">{cal.totals.orders} pedidos · {cal.totals.units} piezas · {mxn(cal.totals.totalCents)}</span>
            <Refresher />
          </div>
        </div>

        {cal.neighborhoods.length === 0 && <div className="card muted">No hay ventanas de entrega este día.</div>}
        {cal.neighborhoods.map((n) => (
          <section key={n.id} className="hood">
            <h3>{n.name}</h3>
            <div className="windows">
              {n.windows.map((w) => {
                const full = (w.max_orders != null && w.reserved_orders >= w.max_orders) || (w.max_units != null && w.reserved_units >= w.max_units);
                return (
                  <div key={w.slot_id} className={`win ${full ? "full" : ""}`} data-slot={w.slot_id}>
                    <header>
                      <strong>{ventana(w.start_time, w.end_time)}</strong>
                      <span className="small mono">
                        {w.reserved_orders}{w.max_orders != null ? `/${w.max_orders}` : ""} pedidos · {w.reserved_units}{w.max_units != null ? `/${w.max_units}` : ""} pzas
                        {full && <> · <span className="badge bad">Llena</span></>}
                        {w.closed && <> · <span className="badge">Cerrada</span></>}
                      </span>
                    </header>
                    {w.orders.length === 0 && <div className="empty">Sin pedidos</div>}
                    {w.orders.map((o) => (
                      <div key={o.id} className={`ord ${o.delivery_status === "cancelled" ? "cancelled" : ""} ${Date.parse(o.created_at) > recent ? "new" : ""}`} data-folio={o.folio}>
                        <div className="row between">
                          <strong className="mono">{o.folio}</strong>
                          <span className={`badge ${statusClass[o.delivery_status] ?? ""}`}>{ESTADO_ENTREGA[o.delivery_status]}</span>
                        </div>
                        <div>{o.customer_name} · {o.street} {o.ext_number}</div>
                        <div className="row between small">
                          <span className="muted">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} · vacíos {o.empties_expected}</span>
                          <strong className="mono">{mxn(o.total_cents)}</strong>
                        </div>
                        <div className="small muted">
                          {PAGO[o.payment_method]} · {ESTADO_PAGO[o.payment_status]} · {CANAL[o.channel]}{o.source ? ` (${o.source})` : ""}
                          {o.driver_name ? ` · ${o.driver_name}` : ""}
                          {Date.parse(o.created_at) > recent && <> · <span className="badge warn">Nuevo</span></>}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
