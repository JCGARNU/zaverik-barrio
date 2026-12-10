"use client";

import { useState, useTransition } from "react";
import { coverageNotifyAction, dismissCoverageAction } from "@/app/actions/staff";
import { Icon } from "@/components/brand";
import HoodForm from "./hood-form";

type Demand = { colonia: string; postal_code: string | null; requests: number };

export default function DemandRow({ d }: { d: Demand }) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<{ phone: string; waUrl: string }[] | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card">
      <div className="row between wrap-row">
        <div>
          <strong>{d.colonia}</strong>{d.postal_code && <span className="small muted"> · CP {d.postal_code}</span>}
          <div className="small muted">{d.requests} vecino{d.requests === 1 ? "" : "s"} en lista de espera</div>
        </div>
        <div className="row wrap-row">
          <button className="btn sm" onClick={() => setOpen(!open)}>{open ? "Cerrar" : "Abrir ruta"}</button>
          <button className="btn sm ghost" disabled={pending} onClick={() => start(() => dismissCoverageAction(d.colonia))}>Descartar</button>
        </div>
      </div>
      {open && !links && (
        <div style={{ marginTop: 10 }}>
          <HoodForm title={`Abrir ruta en ${d.colonia}`} init={{ name: d.colonia, postal_code: d.postal_code, fee: 0, active: true, windows: [], fromRequest: d.colonia }}
            onDone={() => start(async () => { const r = await coverageNotifyAction(d.colonia); setLinks(r.links ?? []); })} />
        </div>
      )}
      {links && (
        <div className="alert ok">
          <strong>¡Ruta abierta!</strong> Avísales a tus vecinos en espera:
          <div className="row wrap-row" style={{ marginTop: 8 }}>
            {links.map((l) => (
              <a key={l.phone} className="btn wa sm" href={l.waUrl} target="_blank" rel="noopener noreferrer"><Icon name="whats" />{l.phone.replace(/(\d{2})(\d{4})(\d{4})/, "$1 $2 $3")}</a>
            ))}
          </div>
          <button className="btn sm secondary" style={{ marginTop: 10 }} disabled={pending}
            onClick={() => start(() => dismissCoverageAction(d.colonia))}>Listo, ya les avisé</button>
        </div>
      )}
    </div>
  );
}
