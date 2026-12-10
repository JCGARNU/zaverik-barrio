import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { countOpenAlerts, refreshAlerts } from "@/core/alerts";
import { driverDaySummary } from "@/core/delivery";
import { scheduleByDay } from "@/core/team";
import { DeliveryScene } from "@/components/brand";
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

export default async function DriverHome() {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  const today = localNow(business.timezone).date;
  const d = await withBusiness(business.id, async (tx) => {
    await refreshAlerts(tx, business, today);
    const [day] = await scheduleByDay(tx, today, 1, session.userId);
    const { rows } = await tx.query(
      `SELECT count(DISTINCT a.customer_id)::int AS n FROM addresses a JOIN neighborhoods n ON n.id = a.neighborhood_id
       WHERE n.driver_id = $1`, [session.userId]);
    return {
      day, sum: await driverDaySummary(tx, today, session.userId),
      alerts: await countOpenAlerts(tx, session.userId), customers: rows[0].n as number,
    };
  });

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <header className="driver-top">
        <div className="wrap">
          <div className="row between">
            <div>
              <div className="small" style={{ opacity: 0.85 }}>{business.name} · {fechaRelativa(today, today).split(",")[0]}</div>
              <h1 style={{ margin: 0 }}>Hola, {session.name.split(" ")[0]}</h1>
            </div>
            <div className="row small">
              {session.role !== "driver" && <Link href="/panel">Panel</Link>}
              <form action={logout}><button className="btn sm ghost" style={{ color: "#fff" }}>Salir</button></form>
            </div>
          </div>
          <div className="stat-row">
            <div className="stat"><div className="v">{d.day.scheduled.trips}</div><div className="l">Por entregar</div></div>
            <div className="stat"><div className="v">{d.sum.delivered}</div><div className="l">Entregados</div></div>
            <div className="stat"><div className="v">{d.sum.empties}</div><div className="l">Vacíos</div></div>
            <div className="stat"><div className="v">{mxn(d.sum.cashCents)}</div><div className="l">Efectivo</div></div>
          </div>
        </div>
      </header>

      <main className="wrap">
        <MenuGrid items={[
          { href: "/repartidor/programados", label: "Programados", icon: "calendar", tone: "brand",
            value: d.day.scheduled.trips, hint: `viajes hoy · ${d.day.scheduled.units} ${d.day.scheduled.units === 1 ? "garrafón" : "garrafones"}` },
          { href: "/repartidor/entregados", label: "Entregados", icon: "check",
            value: d.sum.delivered, hint: `viajes hoy · ${d.sum.units} ${d.sum.units === 1 ? "garrafón" : "garrafones"}` },
          { href: "/repartidor/alertas", label: "Alertas de consumo", icon: "bell", tone: d.alerts ? "alert" : "plain",
            value: d.alerts, hint: d.alerts ? "clientes a los que ya les toca" : "nadie pendiente" },
          { href: "/repartidor/nuevo", label: "Registrar cliente nuevo", icon: "plus", hint: "en la puerta, en 1 minuto" },
          { href: "/repartidor/clientes", label: "Mis clientes", icon: "user", value: d.customers, hint: "de mis colonias" },
        ]} />
        {d.day.scheduled.trips === 0 && d.alerts === 0 && (
          <div className="card center">
            <DeliveryScene size={200} accent={business.primary_color} />
            <p className="muted" style={{ marginBottom: 0 }}>Hoy no tienes entregas pendientes. Registra clientes de tu ruta para que te pidan.</p>
          </div>
        )}
      </main>
    </div>
  );
}
