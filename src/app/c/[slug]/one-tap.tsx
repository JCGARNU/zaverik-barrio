"use client";

import { useState } from "react";

type Props = {
  slug: string; addressId: string; items: { productId: string; qty: number }[]; empties: number;
  slotId: string; totalCents: number; paymentMethod: "cash" | "transfer"; source: string;
};

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

/** Repite el pedido habitual con un toque. La misma clave evita duplicados por doble toque o mala señal. */
export default function OneTap(p: Props) {
  const [key] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/c/${p.slug}/orders`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: key, addressId: p.addressId, items: p.items, emptiesReturned: p.empties,
          slotId: p.slotId, paymentMethod: p.paymentMethod, source: p.source, expectedTotalCents: p.totalCents,
        }),
      });
      const j = await r.json();
      if (r.ok) { window.location.assign(j.url + "?nuevo=1"); return; }
      setError((j.error?.message ?? "No pudimos confirmar.") + " Usa “Cambiar cantidad u horario”.");
    } catch {
      setError("Se perdió la conexión. Toca otra vez: no se duplicará tu pedido.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="btn big" onClick={go} disabled={busy}>{busy ? "Confirmando…" : "Pedir con un toque"}</button>
      {error && <div className="alert bad small">{error}</div>}
    </>
  );
}
