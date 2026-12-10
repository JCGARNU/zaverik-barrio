"use client";

import { useState } from "react";
import type { WaterFact, WaterMonth } from "@/core/water";

const PEOPLE = [1, 2, 3, 4, 5, 6];
const PER_PERSON = 2; // litros al día por adulto sano (guía general)
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fmt = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 1 });

/** A · Tu agua del mes: litros, garrafones y vasos con las entregas reales. */
export function WaterMonthCard({ m }: { m: WaterMonth }) {
  const max = Math.max(...m.weeks.map((w) => w.liters), 1);
  const diff = m.prevLiters > 0 ? Math.round(((m.liters - m.prevLiters) / m.prevLiters) * 100) : null;
  const mes = MESES[Number(m.month.slice(5, 7)) - 1];
  const mesAnt = MESES[(Number(m.month.slice(5, 7)) + 10) % 12];
  return (
    <div className="card water">
      <h2>Tu agua de {mes}</h2>
      <div className="water-big">{fmt(m.liters)} L</div>
      <div className="small muted">
        {m.units} garrafón{m.units === 1 ? "" : "es"} · unos {fmt(m.glasses)} vasos
        {diff != null && diff !== 0 && <> · {Math.abs(diff)}% {diff > 0 ? "más" : "menos"} que {mesAnt}</>}
      </div>
      <div className="water-bars" aria-label="Litros por semana">
        {m.weeks.map((w) => (
          <div key={w.label} className="water-bar">
            <span className="small">{w.label}</span>
            <span className="water-track"><span style={{ width: `${(w.liters / max) * 100}%` }} /></span>
            <span className="small water-n">{fmt(w.liters)} L</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** B · La meta de tu casa: guía de litros al día según cuántas personas toman agua. */
export function HouseholdGoal({ slug, initial, unitLiters, last30Liters }: {
  slug: string; initial: number | null; unitLiters: number; last30Liters: number | null;
}) {
  const [people, setPeople] = useState<number | null>(initial);
  const [err, setErr] = useState(false);

  async function choose(n: number) {
    setPeople(n); setErr(false);
    const r = await fetch(`/api/c/${slug}/household`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ people: n }),
    });
    if (!r.ok) setErr(true);
  }

  const daily = people ? people * PER_PERSON : null;
  const lasts = daily ? Math.max(1, Math.round((unitLiters / daily) * 10) / 10) : null;
  const coverage = daily && last30Liters != null ? Math.min(100, Math.round((last30Liters / (daily * 30)) * 100)) : null;

  return (
    <div className="card water">
      <h2>La meta de tu casa</h2>
      <p className="small muted" style={{ marginTop: 0 }}>¿Cuántas personas toman agua en casa?</p>
      <div className="chips wrap-chips" role="radiogroup" aria-label="Personas en casa">
        {PEOPLE.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={people === n} className={`chip num-chip ${people === n ? "on" : ""}`}
            onClick={() => choose(n)}>{n === 6 ? "6+" : n}</button>
        ))}
      </div>
      {daily && (
        <>
          <div className="water-big" style={{ marginTop: 12 }}>{daily} L <span className="small muted water-unit">al día para tu casa</span></div>
          <div className="small muted">Un garrafón de {fmt(unitLiters)} L les dura unos {fmt(lasts!)} días.</div>
          {coverage != null && (
            <>
              <span className="water-track meter" role="img" aria-label={`${coverage}% de la guía`}><span style={{ width: `${coverage}%` }} /></span>
              <div className="small">En los últimos 30 días tomaron {fmt(last30Liters!)} L de garrafón, {coverage}% de la guía.</div>
            </>
          )}
        </>
      )}
      <p className="tiny muted" style={{ marginBottom: 0 }}>
        Guía general para adultos sanos: unos 2 litros de agua al día por persona. Niños, embarazo, ejercicio o calor cambian lo que se necesita. No es consejo médico.
      </p>
      {err && <div className="alert bad small">No se pudo guardar. Intenta de nuevo.</div>}
    </div>
  );
}

/** C · ¿Sabías que…?: un dato con su fuente; cambia en cada visita y se puede pasar al siguiente. */
export function WaterFacts({ facts, start }: { facts: WaterFact[]; start: number }) {
  const [i, setI] = useState(start % facts.length);
  const f = facts[i];
  return (
    <div className="card water-fact">
      <div className="water-fact-k">¿Sabías que…?</div>
      <p className="water-fact-t">{f.text}</p>
      <div className="row between">
        <span className="tiny">
          Fuente: {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer">{f.source}</a> : f.source}
        </span>
        <button type="button" className="water-next" onClick={() => setI((i + 1) % facts.length)} aria-label="Otro dato">Otro dato →</button>
      </div>
    </div>
  );
}
