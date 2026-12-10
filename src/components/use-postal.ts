"use client";

import { useEffect, useState } from "react";

export type PostalInfo = { cp: string; municipality: string; state: string; city: string; settlements: { name: string; kind: string }[] };

/** Consulta las colonias reales de un código postal (SEPOMEX) cuando tiene 5 dígitos. */
export function usePostal(cp: string): { info: PostalInfo | null; status: "idle" | "loading" | "ok" | "notfound" | "error" } {
  const [state, setState] = useState<{ info: PostalInfo | null; status: "idle" | "loading" | "ok" | "notfound" | "error" }>({ info: null, status: "idle" });
  useEffect(() => {
    if (!/^[0-9]{5}$/.test(cp)) { setState({ info: null, status: "idle" }); return; }
    let alive = true;
    setState((s) => ({ info: s.info?.cp === cp ? s.info : null, status: "loading" }));
    fetch(`/api/cp/${cp}`).then(async (r) => {
      if (!alive) return;
      if (r.status === 404) return setState({ info: null, status: "notfound" });
      if (!r.ok) return setState({ info: null, status: "error" });
      setState({ info: await r.json(), status: "ok" });
    }).catch(() => alive && setState({ info: null, status: "error" }));
    return () => { alive = false; };
  }, [cp]);
  return state;
}
