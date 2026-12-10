import { driverDaySummary, routeForDriver } from "@/core/delivery";
import { scheduleByDay } from "@/core/team";
import { DayStrip } from "@/components/menu";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { addDays, fechaRelativa, localNow, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import Stop from "../stop";

export const dynamic = "force-dynamic";

export default async function Delivered({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  const today = localNow(business.timezone).date;
  const { fecha } = await searchParams;
  const date = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= today ? fecha : today;
  const { days, route, sum } = await withBusiness(business.id, async (tx) => ({
    days: await scheduleByDay(tx, addDays(today, -6), 7, session.userId),
    route: await routeForDriver(tx, date, session.userId),
    sum: await driverDaySummary(tx, date, session.userId),
  }));

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="entregados" sub="Lo que ya entregaste y tu corte del día" />
      <main className="wrap">
        <DayStrip kind="Días entregados" selected={date} hrefFor={(d) => `/repartidor/entregados?fecha=${d}`}
          days={days.map((d) => ({ date: d.date, ...d.delivered }))} />
        <div className="card">
          <h2>Corte · {fechaRelativa(date, today)}</h2>
          <table className="sum"><tbody>
            <tr><td>Viajes entregados</td><td>{sum.delivered}</td></tr>
            <tr><td>Garrafones entregados</td><td>{sum.units}</td></tr>
            <tr><td>Vacíos recibidos</td><td>{sum.empties}</td></tr>
            <tr><td>No entregados</td><td>{sum.failed}</td></tr>
            <tr className="total"><td>Efectivo a entregar</td><td>{mxn(sum.cashCents)}</td></tr>
          </tbody></table>
        </div>
        {route.done.length === 0 && <div className="card muted">Sin entregas cerradas este día.</div>}
        {route.done.map((o) => <Stop key={o.id} o={o} kind="done" />)}
      </main>
    </div>
  );
}
