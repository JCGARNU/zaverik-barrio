"use client";

import { useActionState } from "react";
import { saveBusinessAction, type HoodState } from "@/app/actions/staff";

type B = { name: string; tagline: string | null; phone: string | null; whatsapp: string | null; primary_color: string; logo_url: string | null };

export default function BusinessForm({ b }: { b: B }) {
  const [state, action, pending] = useActionState<HoodState, FormData>(saveBusinessAction, {});
  return (
    <form action={action} className="card">
      {state.ok && <div className="alert ok">Guardado. Tus clientes ya lo ven.</div>}
      {state.error && <div className="alert bad">{state.error}</div>}
      <label htmlFor="bn">Nombre del negocio</label>
      <input id="bn" name="name" defaultValue={b.name} required />
      <label htmlFor="bt">Frase corta</label>
      <input id="bt" name="tagline" defaultValue={b.tagline ?? ""} placeholder="Agua purificada a domicilio en tu colonia" />
      <div className="row wrap-row">
        <div className="grow"><label htmlFor="bp">Teléfono para llamadas</label><input id="bp" name="phone" inputMode="tel" defaultValue={b.phone ?? ""} /></div>
        <div className="grow"><label htmlFor="bw">WhatsApp del negocio</label><input id="bw" name="whatsapp" inputMode="tel" defaultValue={b.whatsapp ?? ""} /></div>
      </div>
      <p className="small muted" style={{ margin: "6px 0 0" }}>
        El WhatsApp del negocio aparece como botón “Escríbenos” en la página de tus clientes. Los avisos (liga de registro, “voy en camino”)
        se mandan desde el teléfono de quien toca el botón: el repartidor desde el suyo y tú desde el del negocio.
      </p>
      <div className="row wrap-row">
        <div style={{ width: 140 }}><label htmlFor="bc">Color</label><input id="bc" name="color" type="color" defaultValue={b.primary_color} style={{ height: 50, padding: 4 }} /></div>
        <div className="grow"><label htmlFor="bl">Liga de tu logo <span className="muted">(opcional)</span></label><input id="bl" name="logoUrl" placeholder="https://…" defaultValue={b.logo_url ?? ""} /></div>
      </div>
      <div style={{ marginTop: 14 }}><button className="btn" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</button></div>
    </form>
  );
}
