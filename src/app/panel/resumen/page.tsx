import Link from "next/link";
import { dayReport } from "@/core/team";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { addDays, fechaRelativa, localNow, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Summary({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  const { session, business } = await requireStaff();
  const today = localNow(business.timezone).date;
  const { fecha } = await searchParams;
  const date = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : today;
  const r = await withBusiness(business.id, (tx) => dayReport(tx, date, business.timezone));
  const K = ({ v, l }: { v: string | number; l: string }) => <div className="k"><div className="v">{v}</div><div className="l">{l}</div></div>;

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="resumen" sub={fechaRelativa(date, today)} />
      <main className="wrap wide">
        <div className="row" style={{ marginBottom: 12 }}>
          <Link className="btn sm secondary" href={`/panel/resumen?fecha=${addDays(date, -1)}`} aria-label="Día anterior">← Día anterior</Link>
          {date !== today && <Link className="btn sm secondary" href={`/panel/resumen?fecha=${addDays(date, 1)}`} aria-label="Día siguiente">Día siguiente →</Link>}
          {date !== today && <Link className="small" href="/panel/resumen">Hoy</Link>}
        </div>
        <div className="kv">
          <K v={r.orders} l="Pedidos" />
          <K v={r.units} l="Garrafones pedidos" />
          <K v={r.delivered} l="Viajes entregados" />
          <K v={r.deliveredUnits} l="Garrafones entregados" />
          <K v={r.pending} l="Por entregar" />
          <K v={r.failed} l="No entregados" />
          <K v={r.emptiesReceived} l="Vacíos recibidos" />
          <K v={r.newCustomers} l="Clientes nuevos" />
          <K v={mxn(r.cashCents)} l="Efectivo cobrado" />
          <K v={mxn(r.transferCents)} l="Transferencias confirmadas" />
          <K v={mxn(r.pendingPaymentCents)} l="Por cobrar" />
          <K v={r.cancelled} l="Cancelados" />
        </div>
        <div className="grid2" style={{ marginTop: 16 }}>
          <div className="card">
            <h2>Por repartidor</h2>
            <table className="sum"><tbody>
              {r.byDriver.length === 0 && <tr><td className="muted">Sin pedidos.</td></tr>}
              {r.byDriver.map((d) => (
                <tr key={d.name}><td>{d.name}<div className="small muted">{d.delivered} entregados · {d.units} garr. · {d.pending} pendientes</div></td><td>{mxn(d.cashCents)}</td></tr>
              ))}
            </tbody></table>
          </div>
          <div className="card">
            <h2>Por colonia</h2>
            <table className="sum"><tbody>
              {r.byNeighborhood.length === 0 && <tr><td className="muted">Sin pedidos.</td></tr>}
              {r.byNeighborhood.map((n) => <tr key={n.name}><td>{n.name}</td><td>{n.orders} pedidos · {n.units} garr.</td></tr>)}
            </tbody></table>
          </div>
        </div>
      </main>
    </div>
  );
}
