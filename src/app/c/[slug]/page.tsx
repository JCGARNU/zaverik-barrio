import Link from "next/link";
import { notFound } from "next/navigation";
import { firstAvailableSlot } from "@/core/availability";
import { listNeighborhoods, listProducts } from "@/core/business";
import { listOrdersForCustomer } from "@/core/orders";
import { withBusiness } from "@/lib/db";
import { ESTADO_ENTREGA, fechaRelativa, localNow, mxn, ventana } from "@/lib/format";
import { businessFromSlug, currentCustomerId } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function BusinessHome({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }>;
}) {
  const { slug } = await params;
  const { src } = await searchParams;
  const business = await businessFromSlug(slug);
  if (!business) notFound();
  const today = localNow(business.timezone).date;
  const customerId = await currentCustomerId(business);

  const data = await withBusiness(business.id, async (tx) => {
    const [products, hoods] = await Promise.all([listProducts(tx), listNeighborhoods(tx)]);
    const next = [];
    for (const n of hoods) next.push({ hood: n, slot: await firstAvailableSlot(tx, business, n.id, 1) });
    const upcoming = customerId
      ? (await listOrdersForCustomer(tx, customerId, 5)).filter((o) => o.delivery_date >= today && !["cancelled", "delivered"].includes(o.delivery_status))
      : [];
    return { products, next, upcoming };
  });
  const main = data.products[0];
  const q = src ? `?src=${encodeURIComponent(src)}` : "";
  const qq = (mode: string) => `/c/${slug}/pedir?modo=${mode}${src ? `&src=${encodeURIComponent(src)}` : ""}`;

  return (
    <main>
      <section className="hero">
        <div className="wrap">
          <div className="row" style={{ marginBottom: 10 }}>
            <div className="logo">{business.logo_url ? <img src={business.logo_url} alt="" width={44} height={44} /> : business.name.replace("Purificadora ", "")[0]}</div>
            <div>
              <h1 style={{ margin: 0 }}>{business.name}</h1>
              {business.tagline && <div className="tag small">{business.tagline}</div>}
            </div>
          </div>
          {main && (
            <div>
              <div className="price">{mxn(main.price_cents)}</div>
              <div>{main.name}</div>
            </div>
          )}
        </div>
      </section>

      <div className="wrap stack">
        {data.upcoming.map((o) => (
          <Link key={o.id} href={`/c/${slug}/pedido/${o.folio}`} className="card" style={{ display: "block", textDecoration: "none", color: "inherit" }}>
            <div className="row between"><strong>Tu pedido {o.folio}</strong><span className="badge brand">{ESTADO_ENTREGA[o.delivery_status]}</span></div>
            <div className="muted small">{fechaRelativa(o.delivery_date, today)}, {ventana(o.window_start, o.window_end)}</div>
          </Link>
        ))}

        <div className="card">
          <h2>¿Cuándo te lo llevamos?</h2>
          {data.next.map(({ hood, slot }) => (
            <div key={hood.id} className="row between" style={{ padding: "6px 0" }}>
              <span>{hood.name}</span>
              <strong className="small">{slot ? `${fechaRelativa(slot.date, today).split(",")[0]}, ${ventana(slot.start_time, slot.end_time)}` : "Sin horarios"}</strong>
            </div>
          ))}
        </div>

        <Link className="btn" href={qq("ahora")}>Pedir agua</Link>
        <Link className="btn secondary" href={qq("programar")}>Programar entrega</Link>

        {data.products.length > 1 && (
          <div className="card">
            <h2>Precios</h2>
            {data.products.map((p) => (
              <div key={p.id} className="row between" style={{ padding: "4px 0" }}>
                <span>{p.name}</span><strong>{mxn(p.price_cents)}</strong>
              </div>
            ))}
            <p className="small muted" style={{ marginBottom: 0 }}>Envío sin costo en las colonias que atendemos.</p>
          </div>
        )}

        <div className="center small muted">
          {customerId && <p><Link href={`/c/${slug}/mis-pedidos${q}`}>Mis pedidos</Link></p>}
          {business.phone && <p>¿Prefieres llamar? <a href={`tel:${business.phone}`}>{business.phone}</a></p>}
          <p>Por Zaverik</p>
        </div>
      </div>
    </main>
  );
}
