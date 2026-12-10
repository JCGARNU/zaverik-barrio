import Link from "next/link";
import PanelHeader from "@/components/panel-header";
import { Icon } from "@/components/brand";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import SendLink from "./send-link";

export const dynamic = "force-dynamic";

const VIA: Record<string, string> = { web: "Web", qr: "QR", driver: "Repartidor", owner: "Panel", import: "Importado" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { session, business } = await requireStaff();
  const { q } = await searchParams;
  const term = (q ?? "").trim();
  const rows = await withBusiness(business.id, async (tx) => (await tx.query(
    `SELECT c.id, c.name, c.phone, c.units_lent, c.reorder_days, c.usual_units, c.habit_set_by, c.created_via, c.created_at,
            u.name AS registered_by,
            (SELECT n.name FROM addresses a JOIN neighborhoods n ON n.id = a.neighborhood_id WHERE a.customer_id = c.id ORDER BY a.created_at LIMIT 1) AS colonia,
            (SELECT max(o.delivery_date) FROM orders o WHERE o.customer_id = c.id AND o.delivery_status IN ('delivered','partial')) AS last_delivery,
            (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id AND o.delivery_status <> 'cancelled') AS orders
     FROM customers c LEFT JOIN app_users u ON u.id = c.registered_by
     WHERE ($1 = '' OR c.name ILIKE '%' || $1 || '%' OR c.phone LIKE '%' || $1 || '%')
     ORDER BY c.created_at DESC LIMIT 200`, [term])).rows);
  const lent = rows.reduce((a: number, r: any) => a + r.units_lent, 0);

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="clientes" />
      <main className="wrap wide">
        <div className="row between wrap-row" style={{ marginBottom: 12 }}>
          <div>
            <h1 style={{ margin: 0 }}>Clientes</h1>
            <div className="small muted">{rows.length} clientes · {lent} garrafones prestados</div>
          </div>
          <div className="row wrap-row">
            <Link className="btn sm secondary" href="/panel/clientes/importar">Subir lista</Link>
            <Link className="btn sm" href="/panel/clientes/nuevo" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Icon name="plus" />Nuevo cliente</Link>
          </div>
        </div>
        <form className="row" style={{ marginBottom: 12 }}>
          <input name="q" defaultValue={term} placeholder="Buscar por nombre o teléfono" aria-label="Buscar cliente" />
          <button className="btn sm secondary">Buscar</button>
        </form>
        <div className="scroll-x">
          <table className="table">
            <thead><tr><th>Cliente</th><th>Colonia</th><th>Prestados</th><th>Hábito</th><th>Pedidos</th><th>Alta</th><th></th></tr></thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id}>
                  <td><strong>{r.name || "(sin nombre)"}</strong><div className="small muted mono">{r.phone.replace(/(\d{2})(\d{4})(\d{4})/, "$1 $2 $3")}</div></td>
                  <td>{r.colonia ?? "—"}</td>
                  <td className="mono">{r.units_lent}</td>
                  <td className="small">{r.reorder_days ? `Cada ${r.reorder_days} días` : "—"}{r.usual_units ? ` · ${r.usual_units} garrafón${r.usual_units === 1 ? "" : "es"}` : ""}
                    {r.habit_set_by && <div className="muted">lo dijo: {r.habit_set_by === "customer" ? "el cliente" : r.habit_set_by === "driver" ? "repartidor" : "el negocio"}</div>}</td>
                  <td className="small">{r.orders}{r.last_delivery && <div className="muted">última: {r.last_delivery}</div>}</td>
                  <td className="small">{VIA[r.created_via] ?? r.created_via}{r.registered_by && <div className="muted">{r.registered_by}</div>}</td>
                  <td><SendLink customerId={r.id} /></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="muted">Sin clientes{term ? " con esa búsqueda" : ""}.</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
