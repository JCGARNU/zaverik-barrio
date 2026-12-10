import { routeForDriver } from "@/core/delivery";
import { scheduleByDay } from "@/core/team";
import { DayStrip } from "@/components/menu";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { fechaRelativa, localNow } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import Stop from "../stop";

export const dynamic = "force-dynamic";

export default async function Scheduled({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  const today = localNow(business.timezone).date;
  const { fecha } = await searchParams;
  const date = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha >= today ? fecha : today;
  const { days, route } = await withBusiness(business.id, async (tx) => ({
    days: await scheduleByDay(tx, today, 7, session.userId),
    route: await routeForDriver(tx, date, session.userId),
  }));
  const units = [...route.mine, ...route.free].reduce((a, o) => a + o.units, 0);
  const isToday = date === today;

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="programados" sub="Viajes y garrafones por entregar, por día" />
      <main className="wrap">
        <DayStrip kind="Días programados" selected={date} hrefFor={(d) => `/repartidor/programados?fecha=${d}`}
          days={days.map((d) => ({ date: d.date, ...d.scheduled }))} />
        <div className="section-title">{fechaRelativa(date, today)} · {route.mine.length + route.free.length} viajes · {units} garrafones</div>
        {route.mine.length === 0 && route.free.length === 0 && <div className="card muted">No hay entregas programadas este día.</div>}
        {route.mine.length > 0 && <div className="label-like">Mi ruta ({route.mine.length})</div>}
        {route.mine.map((o) => <Stop key={o.id} o={o} kind="mine" readOnly={!isToday} />)}
        {route.free.length > 0 && <div className="label-like" style={{ marginTop: 12 }}>Sin repartidor ({route.free.length})</div>}
        {route.free.map((o) => <Stop key={o.id} o={o} kind="free" />)}
      </main>
    </div>
  );
}
