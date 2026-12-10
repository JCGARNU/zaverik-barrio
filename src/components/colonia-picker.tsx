"use client";

import { useState } from "react";

type Hood = { id: string; name: string; postal_code?: string | null };

type Props = {
  neighborhoods: Hood[];
  value: string;
  onChange: (id: string) => void;
  /** Colonias sugeridas primero (por ejemplo, las de la ruta del repartidor). */
  preferred?: string[];
  /** Con slug se ofrece la lista de espera cuando la colonia no aparece. */
  waitlist?: { slug: string; phone: string; name: string } | null;
  inputName?: string;
};

/** Selector de colonia: código postal opcional para filtrar y botones grandes para elegir. */
export default function ColoniaPicker({ neighborhoods, value, onChange, preferred = [], waitlist, inputName }: Props) {
  const [cp, setCp] = useState("");
  const [open, setOpen] = useState(false);
  const [colonia, setColonia] = useState("");
  const [phone, setPhone] = useState(waitlist?.phone ?? "");
  const [sent, setSent] = useState<"idle" | "busy" | "ok" | string>("idle");
  const hasCp = neighborhoods.some((n) => n.postal_code);
  const cpOk = /^[0-9]{5}$/.test(cp);
  const ordered = [...neighborhoods].sort((a, b) => Number(preferred.includes(b.id)) - Number(preferred.includes(a.id)));
  const shown = cpOk ? ordered.filter((n) => n.postal_code === cp) : ordered;

  async function join() {
    if (!waitlist) return;
    setSent("busy");
    const r = await fetch(`/api/c/${waitlist.slug}/coverage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: waitlist.phone || phone, postalCode: cpOk ? cp : null, colonia, name: waitlist.name }),
    });
    const j = await r.json().catch(() => ({}));
    setSent(r.ok ? "ok" : (j.error?.message ?? "No se pudo guardar. Intenta de nuevo."));
  }

  return (
    <div className="colonia-picker">
      {inputName && <input type="hidden" name={inputName} value={value === "none" ? "" : value} />}
      {hasCp && (
        <>
          <label htmlFor="cp">Código postal <span className="muted">(opcional)</span></label>
          <input id="cp" inputMode="numeric" maxLength={5} placeholder="5 dígitos" value={cp}
            onChange={(e) => { setCp(e.target.value.replace(/\D/g, "")); setOpen(false); }} />
        </>
      )}
      <div className="label-like">Colonia</div>
      <div className="chips wrap-chips" role="radiogroup" aria-label="Colonia">
        {shown.map((n) => (
          <button type="button" key={n.id} role="radio" aria-checked={value === n.id}
            className={`chip ${value === n.id ? "on" : ""}`} onClick={() => { onChange(n.id); setOpen(false); }}>
            {n.name}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={value === "none"} className={`chip dashed ${value === "none" ? "on" : ""}`}
          onClick={() => { onChange("none"); setOpen(true); }}>
          Mi colonia no aparece
        </button>
      </div>
      {cpOk && shown.length === 0 && !open && (
        <div className="alert small">Todavía no entregamos en el código postal {cp}. Elige otra colonia o anótate en la lista de espera.</div>
      )}
      {(open || value === "none") && (
        waitlist ? (
          <div className="card soft" style={{ marginTop: 10 }}>
            {sent === "ok" ? (
              <p style={{ margin: 0 }}><strong>¡Listo!</strong> Te anotamos. Te avisamos por WhatsApp cuando abramos ruta en tu colonia.</p>
            ) : (
              <>
                <strong>Aún no llegamos a tu colonia</strong>
                <p className="small muted" style={{ margin: "4px 0 0" }}>Anótate y te avisamos en cuanto abramos ruta. Entre más vecinos la pidan, más rápido llegamos.</p>
                <label htmlFor="wc">Nombre de tu colonia</label>
                <input id="wc" value={colonia} onChange={(e) => setColonia(e.target.value)} />
                {!waitlist.phone && (<>
                  <label htmlFor="wp">Tu WhatsApp (10 dígitos)</label>
                  <input id="wp" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </>)}
                {sent !== "idle" && sent !== "busy" && <div className="alert bad small">{sent}</div>}
                <button type="button" className="btn sm" style={{ marginTop: 10 }} disabled={sent === "busy" || colonia.trim().length < 2}
                  onClick={join}>Anotarme en la lista de espera</button>
              </>
            )}
          </div>
        ) : (
          <div className="alert small">Da de alta la colonia en el panel (Colonias) para poder registrar clientes ahí.</div>
        )
      )}
    </div>
  );
}
