import Link from "next/link";
import QRCode from "qrcode";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function QrPage() {
  const { business } = await requireStaff();
  const base = process.env.PUBLIC_BASE_URL ?? "http://localhost:3000";
  const url = `${base}/c/${business.slug}?src=qr`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 320, color: { dark: "#14212b" } });
  return (
    <main className="wrap center stack">
      <div className="noprint" style={{ textAlign: "left" }}><Link href="/panel">← Panel</Link></div>
      <h1>{business.name}</h1>
      <p style={{ fontSize: "1.3rem", fontWeight: 700 }}>Pide tu agua aquí</p>
      <div style={{ maxWidth: 320, margin: "0 auto" }} dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="small muted">{url}</p>
      {business.phone && <p>O llama al {business.phone}</p>}
      <p className="noprint small muted">Imprime esta página (Ctrl+P) para pegarla en el negocio o en los garrafones.</p>
    </main>
  );
}
