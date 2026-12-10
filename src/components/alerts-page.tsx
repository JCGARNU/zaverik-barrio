import { listAlerts, refreshAlerts } from "@/core/alerts";
import type { Business } from "@/core/business";
import type { Session } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { localNow } from "@/lib/format";
import AlertCard from "./alert-card";
import PanelHeader from "./panel-header";

/** Pantalla de alertas de consumo (misma para repartidor y dueño; el repartidor ve solo sus colonias). */
export default async function AlertsScreen({ business, session, mine }: { business: Business; session: Session; mine: boolean }) {
  const today = localNow(business.timezone).date;
  const { open, done } = await withBusiness(business.id, async (tx) => {
    await refreshAlerts(tx, business, today);
    return listAlerts(tx, { driverId: mine ? session.userId : null, today, timezone: business.timezone });
  });
  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="alertas"
        sub={open.length ? `${open.length} ${open.length === 1 ? "cliente ya necesita" : "clientes ya necesitan"} agua` : "Todo al día"} />
      <main className={mine ? "wrap" : "wrap wide"}>
        <div className="card soft small">
          Avísale por WhatsApp desde tu teléfono con un toque. La alerta se queda en <b style={{ color: "var(--bad)" }}>rojo</b> hasta
          que des OK. Si el cliente pide, se quita sola.
        </div>
        {open.length === 0 && <div className="card muted center">No hay clientes pendientes. 🎉</div>}
        {open.map((a) => <AlertCard key={a.id} a={a} today={today} showDriver={!mine} />)}
        {done.length > 0 && <div className="section-title">Resueltas hoy ({done.length})</div>}
        {done.map((a) => <AlertCard key={a.id} a={a} today={today} showDriver={!mine} />)}
      </main>
    </div>
  );
}
