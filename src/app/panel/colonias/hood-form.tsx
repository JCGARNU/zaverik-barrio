"use client";

import { useActionState, useEffect, useState } from "react";
import { saveHoodAction, type HoodState } from "@/app/actions/staff";

const D = ["D", "L", "M", "M", "J", "V", "S"];
const DN = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

type Win = { weekdays: number[]; start: string; end: string; maxOrders: string };
export type HoodInit = {
  id?: string; name: string; postal_code: string | null; fee: number; active: boolean;
  windows: { weekdays: number[]; start: string; end: string; max_orders: number | null }[]; fromRequest?: string;
};

export default function HoodForm({ init, onDone, title }: { init: HoodInit; onDone?: () => void; title: string }) {
  const [state, action, pending] = useActionState<HoodState, FormData>(saveHoodAction, {});
  const [wins, setWins] = useState<Win[]>(init.windows.length
    ? init.windows.map((w) => ({ weekdays: w.weekdays, start: w.start, end: w.end, maxOrders: w.max_orders ? String(w.max_orders) : "" }))
    : [{ weekdays: [1, 2, 3, 4, 5, 6], start: "10:00", end: "12:00", maxOrders: "8" }]);
  const [active, setActive] = useState(init.active);
  useEffect(() => { if (state.ok) onDone?.(); }, [state.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i: number, patch: Partial<Win>) => setWins(wins.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  const toggle = (i: number, d: number) => set(i, { weekdays: wins[i].weekdays.includes(d) ? wins[i].weekdays.filter((x) => x !== d) : [...wins[i].weekdays, d].sort() });
  const payload = JSON.stringify(wins.map((w) => ({ weekdays: w.weekdays, start: w.start, end: w.end, maxOrders: w.maxOrders ? Number(w.maxOrders) : null })));

  return (
    <form action={action} className="card">
      <h2>{title}</h2>
      {state.error && <div className="alert bad">{state.error}</div>}
      {state.ok && !onDone && <div className="alert ok">Guardado.</div>}
      <input type="hidden" name="id" value={init.id ?? ""} />
      <input type="hidden" name="windows" value={payload} />
      <input type="hidden" name="active" value={active ? "on" : "off"} />
      <input type="hidden" name="fromRequest" value={init.fromRequest ?? ""} />
      <div className="row wrap-row">
        <div className="grow"><label htmlFor={`n-${init.id ?? "new"}`}>Colonia</label><input id={`n-${init.id ?? "new"}`} name="name" defaultValue={init.name} required /></div>
        <div style={{ width: 130 }}><label htmlFor={`cp-${init.id ?? "new"}`}>Código postal</label><input id={`cp-${init.id ?? "new"}`} name="postalCode" inputMode="numeric" maxLength={5} defaultValue={init.postal_code ?? ""} /></div>
        <div style={{ width: 120 }}><label htmlFor={`f-${init.id ?? "new"}`}>Envío ($)</label><input id={`f-${init.id ?? "new"}`} name="fee" inputMode="decimal" defaultValue={init.fee} /></div>
      </div>
      <div className="label-like" style={{ marginTop: 14 }}>Horarios de entrega</div>
      {wins.map((w, i) => (
        <div key={i} className="card soft" style={{ padding: 12 }}>
          <div className="days" role="group" aria-label="Días">
            {D.map((d, j) => (
              <button key={j} type="button" className={w.weekdays.includes(j) ? "on" : ""} aria-pressed={w.weekdays.includes(j)} aria-label={DN[j]} onClick={() => toggle(i, j)}>{d}</button>
            ))}
          </div>
          <div className="row wrap-row" style={{ marginTop: 8 }}>
            <div><label htmlFor={`s-${i}`}>De</label><input id={`s-${i}`} type="time" value={w.start} onChange={(e) => set(i, { start: e.target.value })} /></div>
            <div><label htmlFor={`e-${i}`}>A</label><input id={`e-${i}`} type="time" value={w.end} onChange={(e) => set(i, { end: e.target.value })} /></div>
            <div style={{ width: 120 }}><label htmlFor={`m-${i}`}>Máx. pedidos</label><input id={`m-${i}`} inputMode="numeric" value={w.maxOrders} onChange={(e) => set(i, { maxOrders: e.target.value.replace(/\D/g, "") })} /></div>
            {wins.length > 1 && <button type="button" className="btn sm ghost" style={{ color: "var(--bad)", alignSelf: "flex-end" }} onClick={() => setWins(wins.filter((_, j) => j !== i))}>Quitar</button>}
          </div>
        </div>
      ))}
      <button type="button" className="btn sm secondary" onClick={() => setWins([...wins, { weekdays: [1, 2, 3, 4, 5], start: "16:00", end: "18:00", maxOrders: "" }])}>+ Otro horario</button>
      <label className="row" style={{ fontWeight: 500, marginTop: 14 }}>
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} style={{ width: 22, height: 22 }} />
        Entregamos en esta colonia
      </label>
      <div style={{ marginTop: 12 }}><button className="btn" disabled={pending}>{pending ? "Guardando…" : "Guardar colonia"}</button></div>
    </form>
  );
}
