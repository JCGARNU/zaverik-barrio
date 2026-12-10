import AlertsScreen from "@/components/alerts-page";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function OwnerAlerts() {
  const { session, business } = await requireStaff();
  return <AlertsScreen business={business} session={session} mine={false} />;
}
