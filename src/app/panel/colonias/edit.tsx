"use client";

import { useState } from "react";
import { hora } from "@/lib/format";
import HoodForm, { type HoodInit } from "./hood-form";

const DS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function days(ws: number[]) {
  const s = [...ws].sort().join(",");
  if (s === "1,2,3,4,5,6") return "Lun a Sáb";
  if (s === "1,2,3,4,5") return "Lun a Vie";
  if (s === "0,1,2,3,4,5,6") return "Diario";
  return ws.map((d) => DS[d]).join(", ");
}

export default function HoodCard({ h }: { h: HoodInit & { id: string; customers: number } }) {
  const [edit, setEdit] = useState(false);
  if (edit) return <HoodForm title={`Editar ${h.name}`} init={h} onDone={() => setEdit(false)} />;
  return (
    <div className="card" style={{ opacity: h.active ? 1 : 0.6 }}>
      <div className="row between">
        <div>
          <strong style={{ fontSize: "1.1rem" }}>{h.name}</strong>
          <div className="small muted">{h.postal_code ? `CP ${h.postal_code} · ` : ""}Envío {h.fee ? `$${h.fee}` : "gratis"} · {h.customers} clientes{h.active ? "" : " · Pausada"}</div>
        </div>
        <button className="btn sm secondary" onClick={() => setEdit(true)}>Editar</button>
      </div>
      <div className="small" style={{ marginTop: 8 }}>
        {h.windows.length === 0 && <span className="muted">Sin horarios</span>}
        {h.windows.map((w, i) => <div key={i}>{days(w.weekdays)}, {hora(w.start)} a {hora(w.end)}{w.max_orders ? ` · máx. ${w.max_orders}` : ""}</div>)}
      </div>
    </div>
  );
}
