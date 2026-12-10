"use client";

import { useActionState } from "react";
import { importAction, type ImportState } from "@/app/actions/staff";

export default function ImportForm({ colonias }: { colonias: string[] }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importAction, {});
  const ok = state.results?.filter((r) => r.status === "nuevo").length ?? 0;
  return (
    <>
      <form action={action} className="card">
        <p style={{ marginTop: 0 }}>Copia de tu Excel o libreta y pega una línea por cliente, en este orden:</p>
        <p className="mono small" style={{ background: "#f4f7fa", padding: 10, borderRadius: 8 }}>Nombre, Teléfono, Colonia, Calle, Número, Garrafones prestados</p>
        <p className="small muted">Colonias que tienes: {colonias.join(", ")}. Si copias desde Excel, las columnas se separan solas.</p>
        <label htmlFor="t">Lista de clientes</label>
        <textarea id="t" name="text" rows={10} placeholder={"Rosa Pérez, 5512345678, Cuernavaca Centro, Hidalgo, 12, 2\nJuan Díaz, 5598765432, Maravillas, Rosal, 3, 1"} />
        <div style={{ marginTop: 12 }}><button className="btn" disabled={pending}>{pending ? "Subiendo…" : "Subir clientes"}</button></div>
      </form>
      {state.error && <div className="alert bad">{state.error}</div>}
      {state.results && (
        <div className="card">
          <h2>{ok} clientes nuevos</h2>
          <table className="table"><tbody>
            {state.results.map((r) => (
              <tr key={r.line}><td className="mono small">Línea {r.line}</td><td>{r.name}</td>
                <td><span className={`badge ${r.status === "nuevo" ? "ok" : r.status === "error" ? "bad" : ""}`}>{r.status}</span>
                  {r.message && <div className="small muted">{r.message}</div>}</td></tr>
            ))}
          </tbody></table>
          <p className="small muted">Después mándales su liga desde la lista de clientes con el botón verde.</p>
        </div>
      )}
    </>
  );
}
