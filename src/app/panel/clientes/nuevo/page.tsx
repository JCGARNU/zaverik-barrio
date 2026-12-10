import Link from "next/link";
import { listNeighborhoods } from "@/core/business";
import PanelHeader from "@/components/panel-header";
import RegisterForm from "@/components/register-form";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function NewCustomer() {
  const { session, business } = await requireStaff();
  const hoods = await withBusiness(business.id, (tx) => listNeighborhoods(tx));
  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="clientes" />
      <main className="wrap">
        <Link href="/panel/clientes" className="small">← Clientes</Link>
        <h1>Nuevo cliente</h1>
        <RegisterForm neighborhoods={hoods} backHref="/panel/clientes" accent={business.primary_color} />
      </main>
    </div>
  );
}
