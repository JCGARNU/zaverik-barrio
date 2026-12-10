"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { createDriverAction, driverActiveAction, hoodDriverAction, type DriverFormState } from "@/app/actions/team";
import type { DriverView } from "@/core/team";

export function NewDriver() {
  const [state, action, pending] = useActionState<DriverFormState, FormData>(createDriverAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state.at]);
  return (
    <form ref={ref} action={action} className="card">
      <h2>Dar de alta repartidor</h2>
      {state.error && <div className="alert bad">{state.error}</div>}
      {state.ok && <div className="alert ok">Listo. {state.name} ya puede entrar con su correo y contraseña.</div>}
      <label htmlFor="dn">Nombre</label><input id="dn" name="name" required />
      <label htmlFor="de">Correo (con este entra)</label><input id="de" name="email" type="email" required autoComplete="off" />
      <label htmlFor="dp">WhatsApp (10 dígitos, opcional)</label><input id="dp" name="phone" inputMode="tel" />
      <label htmlFor="dw">Contraseña (mínimo 6)</label><input id="dw" name="password" type="text" required minLength={6} autoComplete="new-password" />
      <p className="small muted">Compártele su correo y contraseña. Solo verá la vista de reparto.</p>
      <button className="btn" disabled={pending}>{pending ? "Guardando…" : "Dar de alta"}</button>
    </form>
  );
}

export function DriverCard({ d }: { d: DriverView }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const toggle = (active: boolean) => start(async () => {
    const r = await driverActiveAction(d.id, active);
    setConfirm(false);
    setMsg(r.error ?? (active ? "Reactivado." : r.released ? `Dado de baja. ${r.released} pedidos regresaron a pendientes de asignar.` : "Dado de baja."));
  });
  return (
    <div className="card" data-driver={d.email} style={d.active ? undefined : { opacity: 0.7 }}>
      <div className="row between">
        <div>
          <h2 style={{ margin: 0 }}>{d.name}</h2>
          <div className="small muted">{d.email}{d.phone ? ` · ${d.phone}` : ""}</div>
        </div>
        <span className={`badge ${d.active ? "ok" : ""}`}>{d.active ? "Activo" : "De baja"}</span>
      </div>
      <div className="small" style={{ marginTop: 6 }}>Colonias: {d.neighborhoods.map((n) => n.name).join(", ") || "ninguna"}</div>
      {d.active && <div className="small muted">Hoy: {d.today.delivered} entregados · {d.today.assigned} por entregar</div>}
      {msg && <div className="alert small" style={{ marginTop: 8 }}>{msg}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        {d.active && !confirm && <button className="btn sm ghost" style={{ color: "var(--bad)" }} onClick={() => setConfirm(true)}>Dar de baja</button>}
        {d.active && confirm && (
          <>
            <span className="small">¿Seguro? Ya no podrá entrar.</span>
            <button className="btn sm" style={{ background: "var(--bad)" }} disabled={pending} onClick={() => toggle(false)}>Sí, dar de baja</button>
            <button className="btn sm secondary" onClick={() => setConfirm(false)}>No</button>
          </>
        )}
        {!d.active && <button className="btn sm secondary" disabled={pending} onClick={() => toggle(true)}>Reactivar</button>}
      </div>
    </div>
  );
}

export function HoodDrivers({ hoods, drivers }: { hoods: { id: string; name: string; postal_code: string | null; driver_id: string | null }[]; drivers: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="card">
      <h2>¿Quién atiende cada colonia?</h2>
      <p className="small muted" style={{ marginTop: 0 }}>Su repartidor recibe las alertas de consumo de esa colonia y aparece sugerido al asignar pedidos.</p>
      {error && <div className="alert bad small">{error}</div>}
      {hoods.map((h) => (
        <div key={h.id} className="row between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
          <span>{h.name}{h.postal_code ? <span className="small muted"> · CP {h.postal_code}</span> : null}</span>
          <select aria-label={`Repartidor de ${h.name}`} defaultValue={h.driver_id ?? ""} disabled={pending} style={{ width: "auto" }}
            onChange={(e) => { const v = e.target.value; start(async () => { setError(null); const r = await hoodDriverAction(h.id, v || null); if (r.error) setError(r.error); }); }}>
            <option value="">Sin asignar</option>
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      ))}
      {hoods.length === 0 && <div className="muted small">Primero da de alta colonias.</div>}
    </div>
  );
}
