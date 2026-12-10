"use client";

import { useState } from "react";

const DAYS = [3, 5, 7, 10, 15];

/** El cliente indica cada cuánto pide y cuántos garrafones (sirve para recordarle antes de que se le acabe). */
export default function Habit({ slug, days, units }: { slug: string; days: number | null; units: number | null }) {
  const [d, setD] = useState<number | null>(days);
  const [u, setU] = useState<number>(units ?? 1);
  const [state, setState] = useState<"idle" | "busy" | "ok" | "err">("idle");

  async function save() {
    setState("busy");
    const r = await fetch(`/api/c/${slug}/habit`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reorderDays: d, usualUnits: u }),
    });
    setState(r.ok ? "ok" : "err");
  }

  return (
    <div className="card">
      <h2>¿Cada cuánto se te acaba el agua?</h2>
      <p className="small muted" style={{ marginTop: 0 }}>Así te recordamos antes de que te quedes sin garrafón. Es opcional.</p>
      <div className="chips wrap-chips" role="radiogroup" aria-label="Cada cuántos días">
        {DAYS.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={d === x} className={`chip ${d === x ? "on" : ""}`}
            onClick={() => { setD(x); setState("idle"); }}>Cada {x} días</button>
        ))}
      </div>
      <div className="row between" style={{ marginTop: 12 }}>
        <span>Garrafones cada vez</span>
        <div className="stepper">
          <button type="button" aria-label="Menos" onClick={() => { setU(Math.max(1, u - 1)); setState("idle"); }}>−</button>
          <span className="n">{u}</span>
          <button type="button" aria-label="Más" onClick={() => { setU(Math.min(20, u + 1)); setState("idle"); }}>+</button>
        </div>
      </div>
      <button className="btn secondary" style={{ marginTop: 12 }} onClick={save} disabled={state === "busy" || !d}>
        {state === "ok" ? "Guardado ✓" : "Guardar"}
      </button>
      {state === "err" && <div className="alert bad small">No se pudo guardar. Intenta de nuevo.</div>}
    </div>
  );
}
