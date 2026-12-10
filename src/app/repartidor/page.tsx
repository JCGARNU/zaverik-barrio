import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { driverDaySummary, routeForDriver } from "@/core/delivery";
import { DeliveryScene, Icon } from "@/components/brand";
import { SESSION_COOKIE } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { fechaRelativa, localNow, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import Stop from "./stop";

export const dynamic = "force-dynamic";

async function logout() {
  "use server";
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/panel/login");
}

export default async function DriverHome() {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  const today = localNow(business.timezone).date;
  const { route, sum } = await withBusiness(business.id, async (tx) => ({
    route: await routeForDriver(tx, today, session.userId),
    sum: await driverDaySummary(tx, today, session.userId),
  }));

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <header className="driver-top">
        <div className="wrap">
          <div className="row between">
            <div>
              <div className="small" style={{ opacity: 0.8 }}>{business.name} · {fechaRelativa(today, today).split(",")[0]}</div>
              <h1 style={{ margin: 0 }}>Hola, {session.name.split(" ")[0]}</h1>
            </div>
            <div className="row small">
              {session.role !== "driver" && <Link href="/panel">Panel</Link>}
              <form action={logout}><button className="btn sm ghost" style={{ color: "#fff" }}>Salir</button></form>
            </div>
          </div>
          <div className="stat-row">
            <div className="stat"><div className="v">{route.mine.length}</div><div className="l">Por entregar</div></div>
            <div className="stat"><div className="v">{sum.delivered}</div><div className="l">Entregados</div></div>
            <div className="stat"><div className="v">{sum.empties}</div><div className="l">Vacíos</div></div>
            <div className="stat"><div className="v">{mxn(sum.cashCents)}</div><div className="l">Efectivo</div></div>
          </div>
        </div>
      </header>

      <main className="wrap">
        <Link className="btn" href="/repartidor/nuevo" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Icon name="plus" /> Registrar cliente nuevo
        </Link>

        <div className="section-title">Mi ruta ({route.mine.length})</div>
        {route.mine.length === 0 && (
          <div className="card center">
            <DeliveryScene size={220} accent={business.primary_color} />
            <p className="muted" style={{ marginBottom: 0 }}>No tienes entregas pendientes. Toma pedidos de abajo o registra clientes en tu ruta.</p>
          </div>
        )}
        {route.mine.map((o) => <Stop key={o.id} o={o} kind="mine" />)}

        {route.free.length > 0 && <div className="section-title">Sin repartidor ({route.free.length})</div>}
        {route.free.map((o) => <Stop key={o.id} o={o} kind="free" />)}

        {route.done.length > 0 && <div className="section-title">Cerrados hoy ({route.done.length})</div>}
        {route.done.map((o) => <Stop key={o.id} o={o} kind="done" />)}

        <div className="card" style={{ marginTop: 16 }}>
          <h2>Corte del día</h2>
          <table className="sum"><tbody>
            <tr><td>Entregas</td><td>{sum.delivered}</td></tr>
            <tr><td>Garrafones entregados</td><td>{sum.units}</td></tr>
            <tr><td>Vacíos recibidos</td><td>{sum.empties}</td></tr>
            <tr><td>No entregados</td><td>{sum.failed}</td></tr>
            <tr className="total"><td>Efectivo a entregar</td><td>{mxn(sum.cashCents)}</td></tr>
          </tbody></table>
        </div>
      </main>
    </div>
  );
}
