import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { countOpenAlerts, refreshAlerts } from "@/core/alerts";
import { dashboardSummary } from "@/core/calendar";
import { BusinessLogo } from "@/components/brand";
import { MenuGrid } from "@/components/menu";
import { SESSION_COOKIE } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { fechaRelativa, localNow, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

async function logout() {
  "use server";
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/panel/login");
}

export default async function OwnerMenu() {
  const { session, business } = await requireStaff();
  const today = localNow(business.timezone).date;
  const d = await withBusiness(business.id, async (tx) => {
    await refreshAlerts(tx, business, today);
    const { rows: [x] } = await tx.query(
      `SELECT (SELECT count(*)::int FROM customers) AS customers,
              (SELECT count(*)::int FROM app_users WHERE role = 'driver' AND active) AS drivers,
              (SELECT count(DISTINCT lower(colonia))::int FROM coverage_requests WHERE resolved_at IS NULL) AS waiting,
              (SELECT coalesce(sum(units),0)::int FROM orders WHERE delivery_date = $1 AND delivery_status <> 'cancelled') AS units_today,
              (SELECT count(*)::int FROM orders WHERE delivery_date = $1 AND delivery_status IN ('delivered','partial')) AS delivered,
              (SELECT coalesce(sum(cash_received_cents),0)::int FROM orders WHERE delivery_date = $1) AS cash`, [today]);
    return { sum: await dashboardSummary(tx, today), alerts: await countOpenAlerts(tx), ...x };
  });

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <header className="driver-top">
        <div className="wrap wide">
          <div className="row between">
            <div className="row" style={{ gap: 10 }}>
              <BusinessLogo logoUrl={business.logo_url} color={business.primary_color} size={42} />
              <div>
                <div className="small" style={{ opacity: 0.85 }}>{business.name} · {fechaRelativa(today, today).split(",")[0]}</div>
                <h1 style={{ margin: 0 }}>Hola, {session.name.split(" ")[0]}</h1>
              </div>
            </div>
            <form action={logout}><button className="btn sm ghost" style={{ color: "#fff" }}>Salir</button></form>
          </div>
        </div>
      </header>
      <main className="wrap wide">
        <MenuGrid items={[
          { href: "/panel/hoy", label: "Pedidos de hoy", icon: "list", tone: "brand", value: d.sum.today, hint: `${d.units_today} garrafones · ${d.delivered} entregados` },
          { href: "/panel/pendientes", label: "Pendientes de asignar", icon: "inbox", tone: d.sum.unassigned ? "alert" : "plain",
            value: d.sum.unassigned, hint: d.sum.unassigned ? "toca para asignar repartidor" : "todo asignado" },
          { href: "/panel/alertas", label: "Alertas de consumo", icon: "bell", tone: d.alerts ? "alert" : "plain",
            value: d.alerts, hint: d.alerts ? "clientes a los que ya les toca" : "nadie pendiente" },
          { href: "/panel/calendario", label: "Calendario", icon: "calendar", hint: "colonias y horarios por día" },
          { href: "/panel/reparto", label: "Reparto", icon: "truck", value: d.sum.onTheWay, hint: "en camino ahora" },
          { href: "/panel/resumen", label: "Resumen del día", icon: "chart", value: mxn(d.cash), hint: "efectivo cobrado hoy" },
          { href: "/panel/clientes", label: "Clientes", icon: "user", value: d.customers, hint: "registrar, subir lista, ligas" },
          { href: "/panel/repartidores", label: "Repartidores", icon: "team", value: d.drivers, hint: "alta, baja y colonias" },
          { href: "/panel/qr", label: "QR", icon: "qr", hint: "para que pidan solos" },
          { href: "/panel/colonias", label: "Colonias", icon: "map", hint: d.waiting ? `${d.waiting} colonias en lista de espera` : "códigos postales y horarios" },
          { href: "/panel/negocio", label: "Mi negocio", icon: "gear", hint: "nombre, WhatsApp, logo" },
        ]} />
      </main>
    </div>
  );
}
