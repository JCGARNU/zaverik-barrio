"use client";

import { useState } from "react";

export default function CopyLink({ path }: { path: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    const url = window.location.origin + path;
    try {
      if (navigator.share) await navigator.share({ title: "Mi pedido de agua", url });
      else { await navigator.clipboard.writeText(url); setDone(true); }
    } catch { /* cancelado por el usuario */ }
  }
  return (
    <div className="card small">
      <strong>Guarda tu enlace privado</strong>
      <p className="muted" style={{ margin: "4px 0 8px" }}>Con él puedes consultar este pedido desde otro celular. No lo compartas.</p>
      <button className="btn sm secondary" onClick={copy}>{done ? "Enlace copiado" : "Copiar o compartir enlace"}</button>
    </div>
  );
}
