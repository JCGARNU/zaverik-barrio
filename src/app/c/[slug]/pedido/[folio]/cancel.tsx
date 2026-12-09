"use client";

import { useState } from "react";

export default function CancelButton({ slug, folio }: { slug: string; folio: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true); setError(null);
    const r = await fetch(`/api/c/${slug}/orders/${folio}/cancel`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) window.location.reload();
    else setError(j.error?.message ?? "No pudimos cancelar.");
  }

  if (!open) return <button className="btn ghost" onClick={() => setOpen(true)}>Cancelar pedido</button>;
  return (
    <div className="card stack">
      <strong>¿Cancelar el pedido {folio}?</strong>
      <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Motivo">
        <option value="">Motivo (opcional)</option>
        <option>Todavía tengo agua</option>
        <option>Ya compré en otro lado</option>
        <option>No estaré en casa</option>
        <option>Otro</option>
      </select>
      {error && <div className="alert bad">{error}</div>}
      <button className="btn danger" disabled={busy} onClick={cancel}>{busy ? "Cancelando…" : "Sí, cancelar"}</button>
      <button className="btn ghost" onClick={() => setOpen(false)}>No, conservar</button>
    </div>
  );
}
