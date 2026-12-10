"use client";

import { useState, useTransition } from "react";
import { sendLinkAction } from "@/app/actions/staff";
import { Icon } from "@/components/brand";

export default function SendLink({ customerId }: { customerId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button className="btn wa sm" disabled={pending} onClick={() => start(async () => {
        const r = await sendLinkAction(customerId);
        if (r.waUrl) window.open(r.waUrl, "_blank", "noopener"); else setErr(r.error ?? "Error");
      })}><Icon name="whats" /> Liga</button>
      {err && <div className="small" style={{ color: "var(--bad)" }}>{err}</div>}
    </>
  );
}
