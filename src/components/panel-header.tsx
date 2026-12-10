import Link from "next/link";
import type { Business } from "@/core/business";
import type { Session } from "@/lib/auth";
import { Icon } from "./brand";

const TITLES: Record<string, string> = {
  calendario: "Calendario", clientes: "Clientes", colonias: "Colonias", reparto: "Reparto", qr: "QR para pedir",
  negocio: "Mi negocio", alertas: "Alertas de consumo", resumen: "Resumen del día", repartidores: "Repartidores",
  hoy: "Pedidos de hoy", pendientes: "Pendientes de asignar", programados: "Programados", entregados: "Entregados",
  nuevo: "Nuevo cliente", importar: "Subir lista de clientes",
};

/** Barra de las pantallas internas: regresar al menú y título grande. */
export default function PanelHeader({ business, session, active, title, sub }: {
  business: Business; session: Session; active: string; title?: string; sub?: string;
}) {
  const home = session.role === "driver" ? "/repartidor" : "/panel";
  return (
    <header className="subtop noprint" style={{ ["--brand" as string]: business.primary_color }}>
      <div className="wrap wide">
        <div className="row between">
          <Link href={home} className="back"><Icon name="back" />Menú</Link>
          <span className="small" style={{ opacity: 0.85 }}>{business.name}</span>
        </div>
        <h1>{title ?? TITLES[active] ?? ""}</h1>
        {sub && <div className="small" style={{ opacity: 0.9 }}>{sub}</div>}
      </div>
    </header>
  );
}
