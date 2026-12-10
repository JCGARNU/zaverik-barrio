import { listDrivers } from "@/core/team";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { localNow } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { DriverCard, HoodDrivers, NewDriver } from "./forms";

export const dynamic = "force-dynamic";

export default async function Drivers() {
  const { session, business } = await requireStaff();
  const today = localNow(business.timezone).date;
  const { drivers, hoods } = await withBusiness(business.id, async (tx) => ({
    drivers: await listDrivers(tx, today),
    hoods: (await tx.query("SELECT id, name, postal_code, driver_id FROM neighborhoods WHERE active ORDER BY name")).rows,
  }));
  const active = drivers.filter((d) => d.active);

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="repartidores" sub={`${active.length} activos`} />
      <main className="wrap wide">
        <div className="grid2">
          <div>
            {drivers.map((d) => <DriverCard key={d.id} d={d} />)}
            {drivers.length === 0 && <div className="card muted">Aún no tienes repartidores.</div>}
          </div>
          <div>
            <NewDriver />
            <HoodDrivers hoods={hoods} drivers={active.map((d) => ({ id: d.id, name: d.name }))} />
          </div>
        </div>
      </main>
    </div>
  );
}
