import Link from "next/link";
import { Icon } from "./brand";

export type MenuItem = {
  href: string; label: string; icon: string;
  /** Número grande del mosaico (por ejemplo, pedidos de hoy). */
  value?: string | number;
  hint?: string;
  /** "alert" pinta el mosaico en rojo cuando hay pendientes. */
  tone?: "alert" | "brand" | "plain";
};

/** Menú de inicio en mosaicos grandes, fácil de tocar con el pulgar. */
export function MenuGrid({ items }: { items: MenuItem[] }) {
  return (
    <nav className="menu-grid" aria-label="Menú">
      {items.map((it) => (
        <Link key={it.href + it.label} href={it.href} className={`tile ${it.tone ?? "plain"}`}>
          <span className="tile-ic"><Icon name={it.icon} size={22} /></span>
          <span className="tile-label">{it.label}</span>
          {it.value !== undefined && <span className="tile-value">{it.value}</span>}
          {it.hint && <span className="tile-hint">{it.hint}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Tira de días: tocar un día muestra sus viajes y garrafones. */
export function DayStrip({ days, selected, hrefFor, kind }: {
  days: { date: string; trips: number; units: number }[]; selected: string; hrefFor: (d: string) => string; kind: string;
}) {
  const DN = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  return (
    <div className="day-strip" role="tablist" aria-label={kind}>
      {days.map((d) => {
        const dt = new Date(`${d.date}T12:00:00`);
        return (
          <Link key={d.date} href={hrefFor(d.date)} role="tab" aria-selected={d.date === selected} className={`day ${d.date === selected ? "on" : ""} ${d.trips ? "has" : ""}`}>
            <span className="dn">{DN[dt.getDay()]} {dt.getDate()}</span>
            <span className="dv">{d.trips}</span>
            <span className="du">{d.trips === 1 ? "viaje" : "viajes"} · {d.units} garr.</span>
          </Link>
        );
      })}
    </div>
  );
}
