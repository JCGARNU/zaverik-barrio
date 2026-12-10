import Link from "next/link";
import { listNeighborhoods } from "@/core/business";
import RegisterForm from "@/components/register-form";
import { withBusiness } from "@/lib/db";
import { localNow } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DriverNewCustomer() {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  const today = localNow(business.timezone).date;
  const { hoods, preferred } = await withBusiness(business.id, async (tx) => {
    const hoods = await listNeighborhoods(tx);
    // Primero las colonias de la ruta de hoy de este repartidor.
    const { rows } = await tx.query(
      `SELECT a.neighborhood_id, count(*) AS n FROM orders o JOIN addresses a ON a.id = o.address_id
       WHERE o.delivery_date = $1 AND o.driver_id = $2 GROUP BY a.neighborhood_id ORDER BY n DESC`, [today, session.userId]);
    const { rows: own } = await tx.query("SELECT id FROM neighborhoods WHERE driver_id = $1 AND active ORDER BY name", [session.userId]);
    const preferred = [...new Set([...rows.map((r: any) => r.neighborhood_id as string), ...own.map((r: any) => r.id as string)])];
    return { hoods, preferred };
  });
  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <header className="driver-top">
        <div className="wrap">
          <Link href="/repartidor" className="small">← Menú</Link>
          <h1 style={{ margin: "6px 0 0" }}>Nuevo cliente</h1>
          <div className="small" style={{ opacity: 0.85 }}>Regístralo en la puerta en menos de un minuto.</div>
        </div>
      </header>
      <main className="wrap">
        <RegisterForm neighborhoods={hoods} preferred={preferred} backHref="/repartidor" accent={business.primary_color} />
      </main>
    </div>
  );
}
