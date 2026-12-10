import Link from "next/link";
import { listNeighborhoods } from "@/core/business";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import ImportForm from "./form";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const { session, business } = await requireStaff();
  const hoods = await withBusiness(business.id, (tx) => listNeighborhoods(tx));
  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="clientes" />
      <main className="wrap">
        <Link href="/panel/clientes" className="small">← Clientes</Link>
        <h1>Subir tu lista de clientes</h1>
        <ImportForm colonias={hoods.map((h) => h.name)} />
      </main>
    </div>
  );
}
