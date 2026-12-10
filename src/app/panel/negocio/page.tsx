import PanelHeader from "@/components/panel-header";
import { requireStaff } from "@/lib/session";
import BusinessForm from "./form";

export const dynamic = "force-dynamic";

export default async function BusinessPage() {
  const { session, business } = await requireStaff();
  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="negocio" />
      <main className="wrap">
        <h1>Datos del negocio</h1>
        <BusinessForm b={business} />
      </main>
    </div>
  );
}
