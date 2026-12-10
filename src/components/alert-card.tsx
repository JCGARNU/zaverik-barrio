"use client";

import { useState, useTransition } from "react";
import { alertOkAction, alertWhatsAction } from "@/app/actions/team";
import { Icon } from "./brand";

export type AlertCardData = {
  id: string; customer_name: string; customer_phone: string; due_date: string; cycle_days: number; cycle_source: string;
  usual_units: number | null; last_delivery: string | null; units_lent: number;
  neighborhood: string | null; street: string | null; ext_number: string | null; driver_name: string | null;
  status: string; notified_at: string | null; notified_by_name: string | null; ok_result: string | null; ok_by_name: string | null;
};

const RESULT: Record<string, string> = { will_order: "Va a pedir", not_now: "Ahorita no", no_answer: "No contestó", ordered: "Ya pidió" };
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });

function late(due: string, today: string) {
  const d = Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000);
  if (d < 0) return "Le toca mañana";
  if (d === 0) return "Le toca hoy";
  return `Le tocaba hace ${d} ${d === 1 ? "día" : "días"}`;
}

export default function AlertCard({ a, today, showDriver }: { a: AlertCardData; today: string; showDriver?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(Boolean(a.notified_at));
  const done = a.status !== "open";

  const whats = () => start(async () => {
    setError(null);
    const r = await alertWhatsAction(a.id);
    if (r.error) return setError(r.error);
    setSent(true);
    if (r.waUrl) window.open(r.waUrl, "_blank", "noopener");
  });
  const ok = (result: string) => start(async () => {
    setError(null);
    const r = await alertOkAction(a.id, result);
    if (r.error) setError(r.error);
  });

  return (
    <div className={`alert-card ${done ? "done" : ""}`} data-alert={a.customer_name}>
      <div className="row between">
        <span className="who">{a.customer_name || "(sin nombre)"}</span>
        {done ? <span className="pill ok"><Icon name="check" size={14} />{RESULT[a.ok_result ?? ""] ?? "Listo"}</span>
          : <span className="pill red">{late(a.due_date, today)}</span>}
      </div>
      <div className="small muted">
        {a.street ? `${a.street} ${a.ext_number ?? ""} · ` : ""}{a.neighborhood ?? "Sin colonia"}
        {showDriver && <> · {a.driver_name ? `Ruta de ${a.driver_name}` : "Colonia sin repartidor"}</>}
      </div>
      <div className="small" style={{ marginTop: 6 }}>
        Pide cada <b>{a.cycle_days} días</b> {a.cycle_source === "declared" ? "(lo anotó el cliente o el repartidor)" : a.cycle_source === "household" ? "(calculado por las personas en su casa)" : "(según sus pedidos)"}
        {a.usual_units ? <> · suele pedir <b>{a.usual_units}</b></> : null}
        {a.last_delivery ? <> · última entrega {a.last_delivery}</> : null}
        {a.units_lent ? <> · tiene {a.units_lent} envase{a.units_lent === 1 ? "" : "s"}</> : null}
      </div>
      {done && a.ok_by_name && <div className="small muted">OK de {a.ok_by_name}</div>}
      {!done && (sent || a.notified_at) && (
        <div className="small" style={{ marginTop: 6, color: "var(--warn)" }}>
          WhatsApp enviado{a.notified_by_name ? ` por ${a.notified_by_name}` : ""}{a.notified_at ? ` a las ${hhmm(a.notified_at).replace(/\.$/, "")}` : ""}. Falta el OK.
        </div>
      )}
      {error && <div className="alert bad small">{error}</div>}
      {!done && (
        <>
          <div className="acts">
            <button className="btn wa sm" disabled={pending} onClick={whats}><Icon name="whats" />{sent ? "Mandar otra vez" : "Mandar WhatsApp"}</button>
            <a className="btn sm ghost" href={`tel:${a.customer_phone}`}>Llamar</a>
          </div>
          <div className="small muted" style={{ marginTop: 10 }}>¿Qué pasó? Da OK para quitar el rojo:</div>
          <div className="acts" style={{ marginTop: 6 }}>
            <button className="btn sm" disabled={pending} onClick={() => ok("will_order")}>OK · Va a pedir</button>
            <button className="btn sm secondary" disabled={pending} onClick={() => ok("not_now")}>OK · Ahorita no</button>
            <button className="btn sm secondary" disabled={pending} onClick={() => ok("no_answer")}>OK · No contestó</button>
          </div>
        </>
      )}
    </div>
  );
}
