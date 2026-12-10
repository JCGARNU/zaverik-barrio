"use client";

import { useState, useTransition } from "react";
import { closeAction, failAction, onTheWayAction, takeAction } from "@/app/actions/staff";
import { Icon } from "@/components/brand";
import { mxn, ventana } from "@/lib/format";

export type StopOrder = {
  id: string; folio: string; customer_name: string; customer_phone: string; street: string; ext_number: string; refs: string | null;
  neighborhood: string; window_start: string; window_end: string; delivery_status: string; units: number; empties_expected: number;
  total_cents: number; payment_method: string; payment_status: string; items: { name: string; qty: number }[];
};

export default function Stop({ o, kind, readOnly = false }: { o: StopOrder; kind: "mine" | "free" | "done"; readOnly?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [failing, setFailing] = useState(false);
  const [delivered, setDelivered] = useState(o.units);
  const [empties, setEmpties] = useState(o.empties_expected);
  const [cash, setCash] = useState(o.payment_method === "cash" ? String(o.total_cents / 100) : "0");
  const [reason, setReason] = useState("No había nadie");
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.street} ${o.ext_number}, ${o.neighborhood}`)}`;

  const run = (fn: () => Promise<{ error?: string; waUrl?: string } | { ok: boolean }>) => start(async () => {
    setError(null);
    const r: any = await fn();
    if (r?.error) setError(r.error);
    else if (r?.waUrl) window.location.href = r.waUrl;
  });

  return (
    <div className={`stop ${o.delivery_status === "out_for_delivery" ? "on-way" : ""}`} data-folio={o.folio}>
      <div className="row between">
        <span className="small muted mono">{o.folio} · {ventana(o.window_start, o.window_end)}</span>
        {o.delivery_status === "out_for_delivery" && <span className="badge brand">En camino</span>}
        {kind === "done" && <span className={`badge ${o.delivery_status === "failed" ? "bad" : "ok"}`}>{o.delivery_status === "failed" ? "No entregado" : o.delivery_status === "partial" ? "Parcial" : "Entregado"}</span>}
      </div>
      <div className="addr">{o.street} {o.ext_number}</div>
      <div className="small muted">{o.neighborhood}{o.refs ? ` · ${o.refs}` : ""}</div>
      <div style={{ marginTop: 6 }}>{o.customer_name} · {o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</div>
      <div className="small">
        Vacíos esperados: <b>{o.empties_expected}</b> · {o.payment_method === "cash" ? <>Cobrar <b>{mxn(o.total_cents)}</b> en efectivo</> : <>Transferencia ({o.payment_status === "transfer_confirmed" ? "confirmada" : "por confirmar"})</>}
      </div>
      {error && <div className="alert bad small">{error}</div>}

      {kind === "free" && (
        <div className="acts"><button className="btn" disabled={pending} onClick={() => run(() => takeAction(o.id))}>Tomar pedido</button>
          <a className="btn secondary" href={maps} target="_blank" rel="noopener noreferrer">Ver mapa</a></div>
      )}

      {kind === "mine" && readOnly && (
        <div className="acts">
          <span className="small muted">Programado para otro día.</span>
          <a className="btn sm secondary" href={maps} target="_blank" rel="noopener noreferrer"><Icon name="pin" /> Mapa</a>
        </div>
      )}

      {kind === "mine" && !readOnly && !closing && !failing && (
        <div className="acts">
          {o.delivery_status !== "out_for_delivery" ? (
            <button className="btn wa" disabled={pending} onClick={() => run(() => onTheWayAction(o.id))}><Icon name="whats" />Voy en camino</button>
          ) : (
            <a className="btn secondary" href={maps} target="_blank" rel="noopener noreferrer"><Icon name="pin" /> Mapa</a>
          )}
          <button className="btn" onClick={() => setClosing(true)}><Icon name="check" /> Entregado</button>
          <a className="btn ghost" href={`tel:${o.customer_phone}`}>Llamar</a>
          <button className="btn ghost" style={{ color: "var(--bad)" }} onClick={() => setFailing(true)}>No se pudo</button>
        </div>
      )}

      {kind === "mine" && closing && (
        <div className="card soft" style={{ marginTop: 10, marginBottom: 0 }}>
          <strong>Cerrar entrega</strong>
          <div className="row between" style={{ marginTop: 8 }}>
            <span>Garrafones entregados</span>
            <div className="stepper">
              <button type="button" aria-label="Menos entregados" onClick={() => setDelivered(Math.max(1, delivered - 1))}>−</button>
              <span className="n">{delivered}</span>
              <button type="button" aria-label="Más entregados" onClick={() => setDelivered(Math.min(o.units, delivered + 1))}>+</button>
            </div>
          </div>
          <div className="row between" style={{ marginTop: 8 }}>
            <span>Vacíos recibidos</span>
            <div className="stepper">
              <button type="button" aria-label="Menos vacíos" onClick={() => setEmpties(Math.max(0, empties - 1))}>−</button>
              <span className="n">{empties}</span>
              <button type="button" aria-label="Más vacíos" onClick={() => setEmpties(Math.min(50, empties + 1))}>+</button>
            </div>
          </div>
          {o.payment_method === "cash" && (<>
            <label htmlFor={`cash-${o.id}`}>Efectivo recibido ($)</label>
            <input id={`cash-${o.id}`} inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value.replace(/[^\d.]/g, ""))} />
          </>)}
          <div className="acts">
            <button className="btn secondary" onClick={() => setClosing(false)}>Volver</button>
            <button className="btn" disabled={pending} onClick={() => run(() => closeAction(o.id, delivered, empties, Math.round(Number(cash || 0) * 100)))}>
              {pending ? "Guardando…" : "Confirmar"}
            </button>
          </div>
        </div>
      )}

      {kind === "mine" && failing && (
        <div className="card soft" style={{ marginTop: 10, marginBottom: 0 }}>
          <strong>¿Qué pasó?</strong>
          <div className="chips wrap-chips" style={{ marginTop: 8 }}>
            {["No había nadie", "Dirección no encontrada", "Ya no lo quiso", "Sin dinero"].map((r) => (
              <button key={r} type="button" className={`chip ${reason === r ? "on" : ""}`} onClick={() => setReason(r)}>{r}</button>
            ))}
          </div>
          <div className="acts">
            <button className="btn secondary" onClick={() => setFailing(false)}>Volver</button>
            <button className="btn danger" disabled={pending} onClick={() => run(() => failAction(o.id, reason))}>Guardar</button>
          </div>
        </div>
      )}
    </div>
  );
}
