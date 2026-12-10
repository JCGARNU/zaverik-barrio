import Link from "next/link";
import SendLink from "@/app/panel/clientes/send-link";
import { Icon } from "@/components/brand";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DriverCustomers({ searchParams }: { searchParams: Promise<{ q?: string; todos?: string }> }) {
  const { session, business } = await requireStaff(["driver", "owner", "manager"]);
  const { q, todos } = await searchParams;
  const term = (q ?? "").trim();
  const all = todos === "1" || session.role !== "driver";
  const rows = await withBusiness(business.id, async (tx) => (await tx.query(
    `SELECT c.id, c.name, c.phone, c.units_lent, c.reorder_days, c.usual_units, a.street, a.ext_number, n.name AS colonia,
            (SELECT to_char(max(o.delivery_date), 'YYYY-MM-DD') FROM orders o WHERE o.customer_id = c.id AND o.delivery_status IN ('delivered','partial')) AS last_delivery
     FROM customers c
     LEFT JOIN LATERAL (SELECT * FROM addresses a WHERE a.customer_id = c.id ORDER BY a.created_at DESC LIMIT 1) a ON true
     LEFT JOIN neighborhoods n ON n.id = a.neighborhood_id
     WHERE ($1 = '' OR c.name ILIKE '%' || $1 || '%' OR c.phone LIKE '%' || $1 || '%')
       AND ($2 OR n.driver_id = $3)
     ORDER BY n.name NULLS LAST, c.name LIMIT 300`, [term, all, session.userId])).rows);

  return (
    <div style={{ ["--brand" as string]: business.primary_color }}>
      <PanelHeader business={business} session={session} active="clientes" title={all ? "Clientes" : "Mis clientes"}
        sub={`${rows.length} clientes${all ? "" : " de mis colonias"}`} />
      <main className="wrap">
        <Link className="btn" href="/repartidor/nuevo" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 12 }}>
          <Icon name="plus" /> Registrar cliente nuevo
        </Link>
        <form className="row" style={{ marginBottom: 8 }}>
          {todos === "1" && <input type="hidden" name="todos" value="1" />}
          <input name="q" defaultValue={term} placeholder="Buscar nombre o teléfono" aria-label="Buscar cliente" />
          <button className="btn sm secondary">Buscar</button>
        </form>
        {session.role === "driver" && (
          <div className="small" style={{ marginBottom: 10 }}>
            {all ? <Link href="/repartidor/clientes">Ver solo mis colonias</Link> : <Link href="/repartidor/clientes?todos=1">Ver todos los clientes</Link>}
          </div>
        )}
        <div className="card">
          {rows.length === 0 && <div className="muted">Sin clientes{term ? " con esa búsqueda" : all ? "" : " en tus colonias. Pide al dueño que te asigne colonias"}.</div>}
          {rows.map((r: any) => (
            <div key={r.id} className="cust">
              <div>
                <strong>{r.name || "(sin nombre)"}</strong>
                <div className="small muted">{r.street ? `${r.street} ${r.ext_number} · ` : ""}{r.colonia ?? "Sin colonia"}</div>
                <div className="small">
                  {r.reorder_days ? `Cada ${r.reorder_days} días` : "Sin hábito"}{r.usual_units ? ` · ${r.usual_units} garr.` : ""}
                  {r.units_lent ? ` · ${r.units_lent} prestados` : ""}{r.last_delivery ? ` · última ${r.last_delivery}` : ""}
                </div>
              </div>
              <div className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <a className="btn sm secondary" href={`tel:${r.phone}`}>Llamar</a>
                <SendLink customerId={r.id} />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
