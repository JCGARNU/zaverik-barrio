import AlertsScreen from "@/components/alerts-page";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DriverAlerts() {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  return <AlertsScreen business={business} session={session} mine={session.role === "driver"} />;
}
