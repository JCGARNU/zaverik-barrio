"use client";

import { useState, useTransition } from "react";
import { assignAction } from "@/app/actions/team";

export type DriverChip = { id: string; name: string };

/** Botones de repartidor: tocar uno asigna el pedido. */
export default function OrderAssign({ orderId, drivers, current, suggested }: {
  orderId: string; drivers: DriverChip[]; current: string | null; suggested?: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState(current);
  if (drivers.length === 0) return <div className="small muted">Da de alta repartidores para asignar pedidos.</div>;
  return (
    <>
      <div className="assign" role="group" aria-label="Asignar repartidor">
        {drivers.map((d) => (
          <button key={d.id} type="button" disabled={pending}
            className={`chip ${sel === d.id ? "on" : ""} ${suggested === d.id && sel !== d.id ? "suggest" : ""}`}
            aria-pressed={sel === d.id}
            onClick={() => start(async () => {
              setError(null);
              const r = await assignAction(orderId, d.id);
              if (r.error) setError(r.error); else setSel(d.id);
            })}>
            {d.name.split(" ")[0]}{suggested === d.id ? " · su ruta" : ""}
          </button>
        ))}
      </div>
      {error && <div className="alert bad small">{error}</div>}
    </>
  );
}
