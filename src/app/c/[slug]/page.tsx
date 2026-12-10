import Link from "next/link";
import { notFound } from "next/navigation";
import { firstAvailableSlot } from "@/core/availability";
import { listNeighborhoods, listProducts } from "@/core/business";
import { customerProfile } from "@/core/customers";
import { listOrdersForCustomer } from "@/core/orders";
import { quote } from "@/core/quote";
import { WATER_FACTS, waterSummary } from "@/core/water";
import { BusinessLogo, CustomerPhoto, Icon } from "@/components/brand";
import { withBusiness } from "@/lib/db";
import { ESTADO_ENTREGA, fechaRelativa, localNow, mxn, ventana } from "@/lib/format";
import { businessFromSlug, currentCustomerId } from "@/lib/session";
import Habit from "./habit";
import OneTap from "./one-tap";
import { HouseholdGoal, WaterFacts, WaterMonthCard } from "./tu-agua";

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
    const profile = customerId ? await customerProfile(tx, customerId) : null;
    const upcoming = customerId
      ? (await listOrdersForCustomer(tx, customerId, 5)).filter((o) => o.delivery_date >= today && !["cancelled", "delivered", "partial", "failed"].includes(o.delivery_status))
      : [];

    // Pedido habitual para "Pedir con un toque": el último, o lo que declaró / le prestaron.
    let usual = null as null | {
      addressId: string; street: string; hood: string; items: { productId: string; qty: number }[]; empties: number;
      slot: { id: string; date: string; start_time: string; end_time: string }; totalCents: number; summary: string; pay: "cash" | "transfer";
    };
    const main = products[0];
    if (profile && main && profile.addresses.length && upcoming.length === 0) {
      const addr = profile.addresses.find((a) => a.id === profile.lastOrder?.addressId) ?? profile.addresses[0];
      const qty = profile.usual_units ?? (profile.units_lent || 1);
      const items = profile.lastOrder?.items.length ? profile.lastOrder.items : [{ productId: main.id, qty }];
      const empties = profile.lastOrder ? profile.lastOrder.empties : Math.min(profile.units_lent, qty);
      try {
        const q = await quote(tx, business, { neighborhoodId: addr.neighborhood_id, items, emptiesReturned: empties });
        const slot = await firstAvailableSlot(tx, business, addr.neighborhood_id, q.units);
        if (slot) {
          usual = {
            addressId: addr.id, street: `${addr.street} ${addr.ext_number}`, hood: addr.neighborhood, items, empties, slot,
            totalCents: q.totalCents, summary: q.lines.map((l) => `${l.qty} × ${l.name}`).join(", "),
            pay: profile.lastOrder?.paymentMethod === "transfer" ? "transfer" : "cash",
          };
        }
      } catch { /* producto o colonia ya no disponible: se ofrece el pedido normal */ }
    }
    const next = [];
    if (!profile) for (const n of hoods) next.push({ hood: n, slot: await firstAvailableSlot(tx, business, n.id, 1) });
    const water = profile ? await waterSummary(tx, profile.id, today) : null;
    return { products, next, upcoming, profile, usual, water };
  });

  const main = data.products[0];
  const p = data.profile;
  const first = p?.name.split(" ")[0];
  const q = src ? `?src=${encodeURIComponent(src)}` : "";
  const qq = (mode: string) => `/c/${slug}/pedir?modo=${mode}${src ? `&src=${encodeURIComponent(src)}` : ""}`;

  return (
    <main>
      <section className="hero hero-x">
        <div className="wrap">
          <div className="row" style={{ gap: 12 }}>
            <BusinessLogo logoUrl={business.logo_url} color={business.primary_color} />
            <div>
              <h1 style={{ margin: 0 }}>{business.name}</h1>
              {business.tagline && <div className="tag small">{business.tagline}</div>}
            </div>
          </div>
          <div className="hero-body">
            <div className="hero-copy">
              {p ? (
                <>
                  <div className="hello">Hola, {first}</div>
                  <div className="tag">{data.usual ? "¿Te llevamos lo de siempre?" : "¿Qué te llevamos hoy?"}</div>
                </>
              ) : main && (
                <>
                  <div className="price">{mxn(main.price_cents)}</div>
                  <div>{main.name}</div>
                  <div className="tag small" style={{ marginTop: 6 }}>A tu puerta, en el horario que elijas.</div>
                </>
              )}
            </div>
            <div className="hero-art"><CustomerPhoto size={150} photo="cliente" /></div>
          </div>
        </div>
      </section>

      <div className="wrap stack lift">
        {data.upcoming.map((o) => (
          <Link key={o.id} href={`/c/${slug}/pedido/${o.folio}`} className="card" style={{ display: "block", textDecoration: "none", color: "inherit" }}>
            <div className="row between"><strong>Tu pedido {o.folio}</strong><span className="badge brand">{ESTADO_ENTREGA[o.delivery_status]}</span></div>
            <div className="muted small">{fechaRelativa(o.delivery_date, today)}, {ventana(o.window_start, o.window_end)}</div>
          </Link>
        ))}

        {data.usual && (
          <div className="card usual">
            <div className="row between"><strong>{data.usual.summary}</strong><strong>{mxn(data.usual.totalCents)}</strong></div>
            {data.usual.empties > 0 && <div className="small muted">Entregas {data.usual.empties} vacío{data.usual.empties === 1 ? "" : "s"}.</div>}
            <div className="meta">
              <div><Icon name="pin" />{data.usual.street}, {data.usual.hood}</div>
              <div><Icon name="clock" />{fechaRelativa(data.usual.slot.date, today).split(",")[0]}, {ventana(data.usual.slot.start_time, data.usual.slot.end_time)}</div>
              <div><Icon name="cash" />Pagas {data.usual.pay === "cash" ? "en efectivo al recibir" : "por transferencia"}</div>
            </div>
            <OneTap slug={slug} addressId={data.usual.addressId} items={data.usual.items} empties={data.usual.empties}
              slotId={data.usual.slot.id} totalCents={data.usual.totalCents} paymentMethod={data.usual.pay} source={src ?? "liga"} />
            <Link className="btn ghost" href={qq("programar")}>Cambiar cantidad u horario</Link>
          </div>
        )}

        {!p && (
          <div className="card">
            <h2>¿Cuándo te lo llevamos?</h2>
            {data.next.map(({ hood, slot }) => (
              <div key={hood.id} className="row between" style={{ padding: "6px 0" }}>
                <span>{hood.name}</span>
                <strong className="small">{slot ? `${fechaRelativa(slot.date, today).split(",")[0]}, ${ventana(slot.start_time, slot.end_time)}` : "Sin horarios"}</strong>
              </div>
            ))}
          </div>
        )}

        {!data.usual && (
          <>
            <Link className="btn" href={qq("ahora")}>Pedir agua</Link>
            <Link className="btn secondary" href={qq("programar")}>Programar entrega</Link>
          </>
        )}

        {data.water && (
          <section className="stack" aria-label="Tu agua">
            {data.water.month && <WaterMonthCard m={data.water.month} />}
            <HouseholdGoal slug={slug} initial={data.water.householdSize} unitLiters={data.water.unitLiters}
              last30Liters={data.water.month ? data.water.month.last30Liters : null} />
          </section>
        )}

        <WaterFacts facts={WATER_FACTS} start={Math.floor(Math.random() * WATER_FACTS.length)} />

        {p && <Habit slug={slug} days={p.reorder_days} units={p.usual_units} />}

        {!p && (
          <div className="card how">
            <h2>Así de fácil</h2>
            <ol>
              <li><b>Elige</b> cuántos garrafones y tu horario.</li>
              <li><b>Confirma</b> y recibe tu folio al instante.</li>
              <li><b>Recibe</b> en tu puerta y paga al repartidor.</li>
            </ol>
          </div>
        )}

        {data.products.length > 1 && (
          <div className="card">
            <h2>Precios</h2>
            {data.products.map((pr) => (
              <div key={pr.id} className="row between" style={{ padding: "4px 0" }}>
                <span>{pr.name}</span><strong>{mxn(pr.price_cents)}</strong>
              </div>
            ))}
          </div>
        )}

        <div className="center small muted">
          {customerId && <p><Link href={`/c/${slug}/mis-pedidos${q}`}>Mis pedidos</Link></p>}
          {business.whatsapp && (
            <p><a className="btn wa sm" href={`https://wa.me/52${business.whatsapp}?text=${encodeURIComponent(`Hola ${business.name}, tengo una pregunta.`)}`}
              target="_blank" rel="noopener noreferrer"><Icon name="whats" /> Escríbenos por WhatsApp</a></p>
          )}
          {business.phone && <p>¿Prefieres llamar? <a href={`tel:${business.phone}`}>{business.phone}</a></p>}
          <p>Por <b>Zaverik</b></p>
        </div>
      </div>
    </main>
  );
}
