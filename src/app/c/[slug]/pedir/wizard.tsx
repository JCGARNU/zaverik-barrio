"use client";

import { useEffect, useMemo, useState } from "react";
import { fechaLarga, fechaRelativa, mxn, PAGO, ventana } from "@/lib/format";

type Product = { id: string; name: string; liters: number; price_cents: number; returnable: boolean; deposit_cents: number };
type Hood = { id: string; name: string; delivery_fee_cents: number };
type Address = { id: string; label: string; street: string; ext_number: string; neighborhood_id: string; neighborhood: string; refs: string | null };
type Slot = { id: string; date: string; start_time: string; end_time: string; bookable: boolean; reason?: string;
  max_orders: number | null; reserved_orders: number; max_units: number | null; reserved_units: number };
type Quote = { subtotalCents: number; deliveryFeeCents: number; depositCents: number; totalCents: number; lentUnits: number; units: number;
  lines: { name: string; qty: number; lineCents: number }[] };

type Props = {
  slug: string; businessName: string; phone: string | null; mode: "ahora" | "programar"; source: string; today: string;
  products: Product[]; neighborhoods: Hood[];
  profile: { name: string; addresses: Address[]; lastOrder: { items: { productId: string; qty: number }[]; empties: number; paymentMethod: string; addressId: string } | null } | null;
};

const STEPS = ["Domicilio", "Producto", "Horario", "Pago", "Confirmar"];

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function cupo(s: Slot) {
  if (s.reason === "full") return "Lleno";
  if (s.reason === "closed") return "Cerrado";
  if (s.reason === "past") return "No disponible";
  const left = s.max_orders != null ? s.max_orders - s.reserved_orders : null;
  return left != null && left <= 3 ? `Quedan ${left}` : "Disponible";
}

export default function OrderWizard(p: Props) {
  const saved = p.profile?.addresses ?? [];
  const last = p.profile?.lastOrder ?? null;
  const [step, setStep] = useState(0);
  const [key] = useState(newKey);

  // Domicilio
  const [addressId, setAddressId] = useState<string>(last?.addressId ?? saved[0]?.id ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [street, setStreet] = useState("");
  const [ext, setExt] = useState("");
  const [hoodId, setHoodId] = useState("");
  const [refs, setRefs] = useState("");
  const usingSaved = !!addressId;
  const neighborhoodId = usingSaved ? saved.find((a) => a.id === addressId)?.neighborhood_id ?? "" : hoodId;

  // Producto
  const initialQty = Object.fromEntries(p.products.map((pr, i) => [pr.id, last?.items.find((x) => x.productId === pr.id)?.qty ?? (last ? 0 : i === 0 ? 1 : 0)]));
  const [qty, setQty] = useState<Record<string, number>>(initialQty);
  const items = p.products.filter((pr) => (qty[pr.id] ?? 0) > 0).map((pr) => ({ productId: pr.id, qty: qty[pr.id] }));
  const returnable = p.products.reduce((a, pr) => a + (pr.returnable ? qty[pr.id] ?? 0 : 0), 0);
  const [empties, setEmpties] = useState<number>(last?.empties ?? returnable);
  const [emptiesTouched, setEmptiesTouched] = useState(!!last);
  useEffect(() => { if (!emptiesTouched) setEmpties(returnable); else if (empties > returnable) setEmpties(returnable); }, [returnable]); // eslint-disable-line react-hooks/exhaustive-deps
  const units = items.reduce((a, i) => a + i.qty, 0);

  // Horario
  const [mode, setMode] = useState(p.mode);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [first, setFirst] = useState<Slot | null | undefined>(undefined);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [day, setDay] = useState<string>("");

  // Pago y confirmación
  const [pay, setPay] = useState<"cash" | "transfer">((last?.paymentMethod as "cash" | "transfer") ?? "cash");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<Slot[]>([]);

  async function loadSlots() {
    setSlots(null); setFirst(undefined); setError(null);
    const base = `/api/c/${p.slug}/slots?neighborhoodId=${neighborhoodId}&units=${units}`;
    const r = await fetch(mode === "ahora" ? base + "&first=1" : base, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { setError(j.error?.message ?? "No pudimos cargar horarios."); return; }
    if (mode === "ahora") { setFirst(j.first); setSlot(j.first); }
    else {
      setSlots(j.slots);
      const firstDay = (j.slots as Slot[]).find((s) => s.bookable)?.date ?? j.slots[0]?.date ?? "";
      setDay((d) => d && j.slots.some((s: Slot) => s.date === d) ? d : firstDay);
    }
  }
  useEffect(() => { if (step === 2 && neighborhoodId && units > 0) loadSlots(); }, [step, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadQuote() {
    setQuote(null); setError(null);
    const r = await fetch(`/api/c/${p.slug}/quote`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ neighborhoodId, items, emptiesReturned: empties }) });
    const j = await r.json();
    if (!r.ok) { setError(j.error?.message ?? "No pudimos calcular el total."); return; }
    setQuote(j.quote);
  }
  useEffect(() => { if (step === 4) loadQuote(); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => [...new Set((slots ?? []).map((s) => s.date))], [slots]);

  function canNext(): string | null {
    if (step === 0) {
      if (usingSaved) return null;
      if (!p.profile && name.trim().length < 2) return "Escribe tu nombre.";
      if (!p.profile && phone.replace(/\D/g, "").length !== 10) return "Escribe tu teléfono a 10 dígitos.";
      if (!street.trim() || !ext.trim()) return "Escribe calle y número.";
      if (!hoodId) return "Elige tu colonia.";
      if (hoodId === "none") return "none";
    }
    if (step === 1 && units === 0) return "Elige al menos un producto.";
    if (step === 2 && !slot) return "Elige un horario.";
    return null;
  }

  async function confirm() {
    if (!quote || !slot) return;
    setBusy(true); setError(null); setAlternatives([]);
    try {
      const r = await fetch(`/api/c/${p.slug}/orders`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: key,
          customer: p.profile ? undefined : { name, phone },
          addressId: usingSaved ? addressId : undefined,
          address: usingSaved ? undefined : { street, extNumber: ext, neighborhoodId: hoodId, refs },
          items, emptiesReturned: empties, slotId: slot.id, paymentMethod: pay, source: p.source,
          privacyAccepted: privacy, expectedTotalCents: quote.totalCents,
        }),
      });
      const j = await r.json();
      if (r.ok) { window.location.assign(j.url + "?nuevo=1"); return; }
      const e = j.error ?? {};
      if (e.code === "slot_full" || e.code === "slot_unavailable") { setAlternatives(e.alternatives ?? []); setError(e.message); }
      else if (e.code === "price_changed") { setQuote(e.quote); setError(e.message); }
      else setError(e.message ?? "No pudimos confirmar. Intenta de nuevo.");
    } catch {
      setError("Se perdió la conexión. Toca Confirmar otra vez: no se duplicará tu pedido.");
    } finally {
      setBusy(false);
    }
  }

  const blocker = canNext();
  const hoodName = usingSaved ? saved.find((a) => a.id === addressId)?.neighborhood : p.neighborhoods.find((n) => n.id === hoodId)?.name;

  return (
    <main className="wrap">
      <div className="row between" style={{ marginBottom: 6 }}>
        <a href={`/c/${p.slug}`} className="small">← {p.businessName}</a>
        <span className="small muted">Paso {step + 1} de {STEPS.length}</span>
      </div>
      <div className="progress">{STEPS.map((s, i) => <span key={s} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <section>
          <h1>{p.profile ? `Hola, ${p.profile.name.split(" ")[0]}` : "¿Dónde te lo entregamos?"}</h1>
          {saved.map((a) => (
            <button key={a.id} className={`choice ${addressId === a.id ? "on" : ""}`} onClick={() => setAddressId(a.id)}>
              <strong>{a.label}</strong> · {a.street} {a.ext_number}<br /><span className="small muted">{a.neighborhood}{a.refs ? ` · ${a.refs}` : ""}</span>
            </button>
          ))}
          {saved.length > 0 && (
            <button className={`choice ${!usingSaved ? "on" : ""}`} onClick={() => setAddressId("")}>Otro domicilio</button>
          )}
          {!usingSaved && (
            <div>
              {!p.profile && (<>
                <label htmlFor="n">Nombre</label>
                <input id="n" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                <label htmlFor="t">Teléfono (10 dígitos)</label>
                <input id="t" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </>)}
              <label htmlFor="c">Colonia</label>
              <select id="c" value={hoodId} onChange={(e) => setHoodId(e.target.value)}>
                <option value="">Elige tu colonia</option>
                {p.neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                <option value="none">Mi colonia no aparece</option>
              </select>
              {hoodId === "none" && (
                <div className="alert">Por ahora no entregamos en otras colonias.{p.phone && <> Llámanos al <a href={`tel:${p.phone}`}>{p.phone}</a> y lo revisamos.</>}</div>
              )}
              <div className="row">
                <div className="grow"><label htmlFor="s">Calle</label><input id="s" autoComplete="address-line1" value={street} onChange={(e) => setStreet(e.target.value)} /></div>
                <div style={{ width: 110 }}><label htmlFor="x">Número</label><input id="x" value={ext} onChange={(e) => setExt(e.target.value)} /></div>
              </div>
              <label htmlFor="r">Referencias <span className="muted">(opcional)</span></label>
              <input id="r" placeholder="Portón verde, junto a la tienda…" value={refs} onChange={(e) => setRefs(e.target.value)} />
            </div>
          )}
        </section>
      )}

      {step === 1 && (
        <section>
          <h1>¿Qué necesitas?</h1>
          {p.products.map((pr) => (
            <div key={pr.id} className="card row between">
              <div><strong>{pr.name}</strong><div className="muted">{mxn(pr.price_cents)}</div></div>
              <div className="stepper">
                <button aria-label={`Quitar ${pr.name}`} onClick={() => setQty({ ...qty, [pr.id]: Math.max(0, (qty[pr.id] ?? 0) - 1) })}>−</button>
                <span className="n">{qty[pr.id] ?? 0}</span>
                <button aria-label={`Agregar ${pr.name}`} onClick={() => setQty({ ...qty, [pr.id]: Math.min(20, (qty[pr.id] ?? 0) + 1) })}>+</button>
              </div>
            </div>
          ))}
          {returnable > 0 && (
            <div className="card">
              <strong>¿Cuántos envases vacíos nos entregas?</strong>
              <div className="row between" style={{ marginTop: 8 }}>
                <span className="small muted">{empties < returnable ? `Te prestamos ${returnable - empties} envase${returnable - empties > 1 ? "s" : ""}` : "Cambiamos todos tus envases"}</span>
                <div className="stepper">
                  <button aria-label="Menos envases" onClick={() => { setEmptiesTouched(true); setEmpties(Math.max(0, empties - 1)); }}>−</button>
                  <span className="n">{empties}</span>
                  <button aria-label="Más envases" onClick={() => { setEmptiesTouched(true); setEmpties(Math.min(returnable, empties + 1)); }}>+</button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {step === 2 && (
        <section>
          <h1>¿Cuándo te lo llevamos?</h1>
          <p className="muted small">Horarios para {hoodName}.</p>
          {mode === "ahora" && (
            first === undefined ? <p>Buscando el primer horario…</p> :
            first === null ? <div className="alert">No hay horarios disponibles en los próximos días. <button className="btn ghost" onClick={() => setMode("programar")}>Ver calendario</button></div> :
            <div>
              <div className="card center">
                <div className="muted">Primer horario disponible</div>
                <div style={{ fontSize: "1.3rem", fontWeight: 800, marginTop: 4 }}>{fechaRelativa(first.date, p.today)}</div>
                <div style={{ fontSize: "1.2rem" }}>{ventana(first.start_time, first.end_time)}</div>
              </div>
              <button className="btn ghost" onClick={() => { setSlot(null); setMode("programar"); }}>Elegir otro día u horario</button>
            </div>
          )}
          {mode === "programar" && (
            slots === null ? <p>Cargando calendario…</p> :
            <div>
              <div className="chips" role="tablist">
                {days.map((d) => {
                  const any = slots.some((s) => s.date === d && s.bookable);
                  return <button key={d} className={`chip ${day === d ? "on" : ""}`} onClick={() => setDay(d)} style={{ opacity: any ? 1 : 0.5 }}>
                    {fechaRelativa(d, p.today).split(",")[0].replace(/^(\w)/, (m) => m.toUpperCase()).split(" ").slice(0, 2).join(" ")}
                  </button>;
                })}
              </div>
              <p className="small muted">{day && fechaLarga(day)}</p>
              {slots.filter((s) => s.date === day).map((s) => (
                <button key={s.id} disabled={!s.bookable} className={`choice ${slot?.id === s.id ? "on" : ""}`} onClick={() => setSlot(s)}>
                  <div className="row between"><strong>{ventana(s.start_time, s.end_time)}</strong>
                    <span className={`badge ${s.bookable ? "ok" : "bad"}`}>{cupo(s)}</span></div>
                </button>
              ))}
              {days.length === 0 && <div className="alert">No hay horarios en los próximos días.</div>}
            </div>
          )}
        </section>
      )}

      {step === 3 && (
        <section>
          <h1>¿Cómo pagas?</h1>
          {(["cash", "transfer"] as const).map((m) => (
            <button key={m} className={`choice ${pay === m ? "on" : ""}`} onClick={() => setPay(m)}>
              <strong>{PAGO[m]}</strong><br />
              <span className="small muted">{m === "cash" ? "Pagas al recibir." : "El negocio confirma tu transferencia al recibirla."}</span>
            </button>
          ))}
        </section>
      )}

      {step === 4 && (
        <section>
          <h1>Revisa tu pedido</h1>
          {!quote && !error && <p>Calculando…</p>}
          {quote && slot && (
            <div className="card">
              <table className="sum"><tbody>
                {quote.lines.map((l) => <tr key={l.name}><td>{l.qty} × {l.name}</td><td>{mxn(l.lineCents)}</td></tr>)}
                <tr><td>Envío</td><td>{quote.deliveryFeeCents ? mxn(quote.deliveryFeeCents) : "Gratis"}</td></tr>
                {quote.depositCents > 0 && <tr><td>Depósito por {quote.lentUnits} envase{quote.lentUnits > 1 ? "s" : ""} prestado{quote.lentUnits > 1 ? "s" : ""}</td><td>{mxn(quote.depositCents)}</td></tr>}
                <tr className="total"><td>Total</td><td>{mxn(quote.totalCents)}</td></tr>
              </tbody></table>
              <div className="stack small" style={{ marginTop: 12 }}>
                <div><strong>Entrega:</strong> {fechaRelativa(slot.date, p.today)}, de {ventana(slot.start_time, slot.end_time)}</div>
                <div><strong>Domicilio:</strong> {usingSaved ? (() => { const a = saved.find((x) => x.id === addressId)!; return `${a.street} ${a.ext_number}, ${a.neighborhood}`; })() : `${street} ${ext}, ${hoodName}`}</div>
                <div><strong>Envases que entregas:</strong> {empties}</div>
                <div><strong>Pago:</strong> {PAGO[pay]}</div>
              </div>
            </div>
          )}
          {!p.profile && (
            <label className="row" style={{ fontWeight: 400, alignItems: "flex-start" }}>
              <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} style={{ width: 24, height: 24, marginTop: 2 }} />
              <span className="small">Acepto el aviso de privacidad. Usamos tus datos solo para entregar y dar seguimiento a tus pedidos.</span>
            </label>
          )}
          {alternatives.length > 0 && (
            <div className="stack">
              {alternatives.map((s) => (
                <button key={s.id} className={`choice ${slot?.id === s.id ? "on" : ""}`} onClick={() => { setSlot(s); setAlternatives([]); setError(null); }}>
                  <strong>{fechaRelativa(s.date, p.today)}</strong>, {ventana(s.start_time, s.end_time)}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {error && error !== "none" && <div className="alert bad" role="alert">{error}</div>}
      {blocker && blocker !== "none" && step < 4 && <p className="small muted">{blocker}</p>}

      <div className="stack" style={{ marginTop: 16 }}>
        {step < 4 ? (
          <button className="btn" disabled={!!blocker} onClick={() => { setError(null); setStep(step + 1); }}>Continuar</button>
        ) : (
          <button className="btn" disabled={busy || !quote || !slot || (!p.profile && !privacy) || alternatives.length > 0} onClick={confirm}>
            {busy ? "Confirmando…" : `Confirmar pedido${quote ? ` · ${mxn(quote.totalCents)}` : ""}`}
          </button>
        )}
        {step > 0 && <button className="btn ghost" disabled={busy} onClick={() => { setError(null); setAlternatives([]); setStep(step - 1); }}>Atrás</button>}
      </div>
    </main>
  );
}
