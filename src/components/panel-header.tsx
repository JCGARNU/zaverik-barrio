import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Business } from "@/core/business";
import { SESSION_COOKIE, type Session } from "@/lib/auth";
import { BusinessLogo, Icon } from "./brand";

async function logout() {
  "use server";
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/panel/login");
}

const LINKS = [
  { href: "/panel", label: "Calendario", icon: "calendar", key: "calendario" },
  { href: "/panel/clientes", label: "Clientes", icon: "user", key: "clientes" },
  { href: "/panel/colonias", label: "Colonias", icon: "map", key: "colonias" },
  { href: "/repartidor", label: "Reparto", icon: "truck", key: "reparto" },
  { href: "/panel/qr", label: "QR", icon: "qr", key: "qr" },
  { href: "/panel/negocio", label: "Negocio", icon: "whats", key: "negocio" },
];

export default function PanelHeader({ business, session, active }: { business: Business; session: Session; active: string }) {
  return (
    <header className="topbar noprint">
      <div className="wrap wide" style={{ paddingTop: 10, paddingBottom: 10 }}>
        <div className="row" style={{ gap: 10 }}>
          <BusinessLogo logoUrl={business.logo_url} color={business.primary_color} size={36} />
          <strong>{business.name}</strong>
        </div>
        <nav className="nav" aria-label="Secciones del panel">
          {LINKS.map((l) => (
            <Link key={l.key} href={l.href} className={active === l.key ? "on" : ""} aria-current={active === l.key ? "page" : undefined}>
              <Icon name={l.icon} />{l.label}
            </Link>
          ))}
        </nav>
        <div className="row small">
          <span>{session.name}</span>
          <form action={logout}><button className="btn sm ghost" style={{ color: "#fff" }}>Salir</button></form>
        </div>
      </div>
    </header>
  );
}
