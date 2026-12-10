"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { registerAction, type RegisterState } from "@/app/actions/staff";
import ColoniaPicker from "./colonia-picker";
import { HappyCustomer, Icon } from "./brand";

type Hood = { id: string; name: string; postal_code: string | null };

const DAYS = [3, 5, 7, 10, 15];

/** Alta rápida de un cliente que ya compra: en la puerta (repartidor) o desde el panel (dueño). */
export default function RegisterForm({ neighborhoods, preferred = [], backHref, accent }: {
  neighborhoods: Hood[]; preferred?: string[]; backHref: string; accent: string;
}) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerAction, {});
  const [hood, setHood] = useState(preferred[0] ?? "");
  const [lent, setLent] = useState(0);
  const [units, setUnits] = useState(1);
  const [days, setDays] = useState<number | null>(null);
  const [formKey, setFormKey] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.ok || state.error) top.current?.scrollIntoView({ behavior: "smooth" }); }, [state.at, state.error]);

  if (state.ok && state.at && state.at > formKey) {
    return (
      <div ref={top} className="stack">
        <div className="card center">
          <HappyCustomer size={150} accent={accent} label="Cliente registrado" />
          <h1 style={{ marginTop: 8 }}>{state.existing ? "Este cliente ya estaba registrado" : "¡Cliente registrado!"}</h1>
          <p className="muted" style={{ margin: 0 }}>{state.name} · {state.phone?.replace(/(\d{2})(\d{4})(\d{4})/, "$1 $2 $3")}</p>
          {state.existing && <p className="small muted">No se duplicó ni se cambiaron sus datos. Puedes mandarle su liga de nuevo.</p>}
        </div>
        <a className="btn wa" href={state.waUrl} target="_blank" rel="noopener noreferrer"><Icon name="whats" size={22} />Mandar su liga por WhatsApp</a>
        <p className="small muted center" style={{ marginTop: 4 }}>Se abre tu WhatsApp con el mensaje listo. Lo mandas tú, sin costo.</p>
        <div className="card qr-label">
          <div className="qr" dangerouslySetInnerHTML={{ __html: state.labelSvg ?? "" }} />
          <div>
            <strong>Etiqueta para su garrafón</strong>
            <p className="small muted" style={{ margin: "4px 0 8px" }}>Con escanearla pide de nuevo, sin escribir nada.</p>
            <button className="btn sm secondary" onClick={() => window.print()}>Imprimir etiqueta</button>
          </div>
        </div>
        <button className="btn secondary noprint" onClick={() => { setFormKey(Date.now()); setHood(preferred[0] ?? ""); setLent(0); setUnits(1); setDays(null); }}>
          Registrar otro cliente
        </button>
        <a className="btn ghost noprint" href={backHref}>Terminar</a>
      </div>
    );
  }

  return (
    <div ref={top}>
    <form key={formKey} action={action} className="stack">
      {state.error && <div className="alert bad">{state.error}</div>}
      <div className="card">
        <label htmlFor="phone">Teléfono (WhatsApp)</label>
        <input id="phone" name="phone" inputMode="tel" autoComplete="off" placeholder="10 dígitos" required />
        <p className="small muted" style={{ margin: "4px 0 0" }}>Si el teléfono ya existe, no se duplica.</p>
        <label htmlFor="name">Nombre</label>
        <input id="name" name="name" autoComplete="off" placeholder="Como le dices al cliente" required />
      </div>
      <div className="card">
        <ColoniaPicker neighborhoods={neighborhoods} value={hood} onChange={setHood} preferred={preferred} inputName="neighborhoodId" />
        <div className="row">
          <div className="grow"><label htmlFor="street">Calle</label><input id="street" name="street" required /></div>
          <div style={{ width: 110 }}><label htmlFor="ext">Número</label><input id="ext" name="extNumber" required /></div>
        </div>
        <label htmlFor="refs">Referencias <span className="muted">(opcional)</span></label>
        <input id="refs" name="refs" placeholder="Portón verde, junto a la tienda…" />
      </div>
      <div className="card">
        <h2>Lo que ya sabes de este cliente</h2>
        <input type="hidden" name="unitsLent" value={lent} />
        <input type="hidden" name="usualUnits" value={units} />
        <input type="hidden" name="reorderDays" value={days ?? ""} />
        <div className="row between">
          <span>Garrafones prestados</span>
          <div className="stepper">
            <button type="button" aria-label="Menos prestados" onClick={() => setLent(Math.max(0, lent - 1))}>−</button>
            <span className="n">{lent}</span>
            <button type="button" aria-label="Más prestados" onClick={() => setLent(Math.min(20, lent + 1))}>+</button>
          </div>
        </div>
        <div className="row between" style={{ marginTop: 10 }}>
          <span>Garrafones por pedido</span>
          <div className="stepper">
            <button type="button" aria-label="Menos por pedido" onClick={() => setUnits(Math.max(1, units - 1))}>−</button>
            <span className="n">{units}</span>
            <button type="button" aria-label="Más por pedido" onClick={() => setUnits(Math.min(20, units + 1))}>+</button>
          </div>
        </div>
        <div className="label-like">Pide cada…</div>
        <div className="chips wrap-chips" role="radiogroup" aria-label="Cada cuántos días pide">
          {DAYS.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={days === d} className={`chip ${days === d ? "on" : ""}`}
              onClick={() => setDays(days === d ? null : d)}>{d} días</button>
          ))}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Opcional. Sirve para recordarle antes de que se le acabe.</p>
      </div>
      <button className="btn big" type="submit" disabled={pending || !hood || hood === "none"}>{pending ? "Guardando…" : "Guardar cliente"}</button>
    </form>
    </div>
  );
}
