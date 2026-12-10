import { listCoverageDemand, listNeighborhoodsAdmin } from "@/core/coverage";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import DemandRow from "./demand";
import HoodCard from "./edit";
import HoodForm from "./hood-form";

export const dynamic = "force-dynamic";

export default async function Colonias() {
  const { session, business } = await requireStaff();
  const { hoods, demand } = await withBusiness(business.id, async (tx) => ({
    hoods: await listNeighborhoodsAdmin(tx), demand: await listCoverageDemand(tx),
  }));
  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="colonias" />
      <main className="wrap wide">
        <h1>Colonias de entrega</h1>
        <p className="muted" style={{ marginTop: 0 }}>Tus clientes escriben su código postal y solo ven las colonias de esa zona donde entregas.</p>
        <div className="grid2">
          <section>
            {hoods.map((h) => (
              <HoodCard key={h.id} h={{ id: h.id, name: h.name, postal_code: h.postal_code, fee: h.delivery_fee_cents / 100, active: h.active,
                windows: h.windows, customers: h.customers }} />
            ))}
          </section>
          <section>
            <HoodForm title="Agregar colonia" init={{ name: "", postal_code: null, fee: 0, active: true, windows: [] }} />
            <h2 style={{ marginTop: 18 }}>Vecinos que te piden llegar</h2>
            {demand.length === 0 && <div className="card muted">Nadie en lista de espera por ahora.</div>}
            {demand.map((d) => <DemandRow key={d.colonia} d={d} />)}
          </section>
        </div>
      </main>
    </div>
  );
}
