import type { Tx } from "@/lib/db";

/**
 * Plus "Tu agua" del cliente: consumo del mes (con sus entregas reales), meta de su casa y datos curiosos.
 * Los datos de salud son guía general con fuente; no son consejo médico.
 */

/** Guía general por persona adulta sana, en litros de agua para beber al día (redondeo conservador). */
export const LITERS_PER_PERSON = 2;
/** Vaso estándar para convertir litros a vasos. */
export const GLASS_ML = 250;

export type WaterMonth = {
  month: string;            // YYYY-MM del mes mostrado
  liters: number;
  units: number;            // garrafones entregados
  glasses: number;
  weeks: { label: string; liters: number }[];
  prevLiters: number;       // mes anterior, para comparar
  last30Liters: number;     // últimos 30 días, para la meta
};

export type WaterSummary = {
  month: WaterMonth | null; // null si nunca ha recibido una entrega
  householdSize: number | null;
  unitLiters: number;       // litros del garrafón principal
};

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (ym: string) => MESES[Number(ym.slice(5, 7)) - 1] ?? "";

function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Resumen de agua del cliente. Usa el mes actual; si aún no tiene entregas este mes, muestra el anterior. */
export async function waterSummary(tx: Tx, customerId: string, today: string): Promise<WaterSummary> {
  const { rows: c } = await tx.query("SELECT household_size FROM customers WHERE id = $1", [customerId]);
  const { rows: pr } = await tx.query(
    "SELECT coalesce(max(liters), 20)::float AS l FROM products WHERE active AND returnable");
  const unitLiters = Number(pr[0]?.l ?? 20);

  // Litros y garrafones por día de entrega (cantidad real si el repartidor la anotó).
  const { rows } = await tx.query(
    `SELECT to_char(o.delivery_date, 'YYYY-MM-DD') AS d,
            sum(oi.liters * coalesce(oi.delivered_qty, oi.qty))::float AS liters,
            sum(CASE WHEN oi.liters >= 10 THEN coalesce(oi.delivered_qty, oi.qty) ELSE 0 END)::int AS units
     FROM orders o JOIN order_items oi ON oi.order_id = o.id
     WHERE o.customer_id = $1 AND o.delivery_status IN ('delivered','partial')
       AND o.delivery_date > $2::date - 70 AND o.delivery_date <= $2::date
     GROUP BY o.delivery_date ORDER BY o.delivery_date`, [customerId, today]);
  const days = rows as { d: string; liters: number; units: number }[];

  const thisYm = today.slice(0, 7);
  const ym = days.some((x) => x.d.startsWith(thisYm)) ? thisYm : prevMonth(thisYm);
  const inMonth = days.filter((x) => x.d.startsWith(ym));
  const sum = (xs: { liters: number }[]) => Math.round(xs.reduce((a, x) => a + Number(x.liters), 0));

  let month: WaterMonth | null = null;
  if (inMonth.length) {
    const liters = sum(inMonth);
    const weeks = [1, 2, 3, 4, 5].map((w) => ({
      label: `Sem ${w}`,
      liters: sum(inMonth.filter((x) => Math.min(5, Math.ceil(Number(x.d.slice(8, 10)) / 7)) === w)),
    }));
    const t = new Date(`${today}T12:00:00Z`).getTime();
    month = {
      month: ym, liters, units: inMonth.reduce((a, x) => a + Number(x.units), 0),
      glasses: Math.round((liters * 1000) / GLASS_ML),
      weeks: weeks[4].liters ? weeks : weeks.slice(0, 4),
      prevLiters: sum(days.filter((x) => x.d.startsWith(prevMonth(ym)))),
      last30Liters: sum(days.filter((x) => t - new Date(`${x.d}T12:00:00Z`).getTime() < 30 * 86400000)),
    };
  }
  return { month, householdSize: c[0]?.household_size ?? null, unitLiters };
}

/** Meta de la casa: litros al día, cuántos días le dura un garrafón y qué tanto de la guía cubrió en 30 días. */
export function householdGoal(people: number, unitLiters: number, last30Liters: number | null) {
  const dailyLiters = people * LITERS_PER_PERSON;
  return {
    dailyLiters,
    daysPerUnit: Math.max(1, Math.round((unitLiters / dailyLiters) * 10) / 10),
    coverage: last30Liters == null ? null : Math.min(100, Math.round((last30Liters / (dailyLiters * 30)) * 100)),
  };
}

export async function setHouseholdSize(tx: Tx, customerId: string, size: number | null): Promise<void> {
  const n = size == null ? null : Math.max(1, Math.min(20, Math.floor(Number(size))));
  await tx.query("UPDATE customers SET household_size = $2 WHERE id = $1", [customerId, n]);
}

export type WaterFact = { text: string; source: string; url: string };

/** "¿Sabías que…?": solo datos con fuente oficial o un cálculo simple que se explica. */
export const WATER_FACTS: WaterFact[] = [
  { text: "Un garrafón de 20 litros rinde unos 80 vasos de agua.", source: "Cálculo con vasos de 250 ml", url: "" },
  { text: "Hasta el 60% del cuerpo de un adulto es agua.", source: "USGS",
    url: "https://www.usgs.gov/water-science-school/science/water-you-water-and-human-body" },
  { text: "El cerebro y el corazón son cerca de 73% agua, y los pulmones cerca de 83%.", source: "USGS",
    url: "https://www.usgs.gov/water-science-school/science/water-you-water-and-human-body" },
  { text: "Para la mayoría de las personas sanas, la sed es una buena guía de cuánto tomar.", source: "National Academies",
    url: "https://nap.nationalacademies.org/catalog/10925/dietary-reference-intakes-for-water-potassium-sodium-chloride-and-sulfate" },
  { text: "Cerca del 20% del agua que necesitas llega con la comida, como frutas y verduras.", source: "National Academies",
    url: "https://nap.nationalacademies.org/catalog/10925/dietary-reference-intakes-for-water-potassium-sodium-chloride-and-sulfate" },
  { text: "La referencia general de agua total al día es de unos 2.7 litros para mujeres y 3.7 para hombres, sumando bebidas y comida.",
    source: "National Academies",
    url: "https://nap.nationalacademies.org/catalog/10925/dietary-reference-intakes-for-water-potassium-sodium-chloride-and-sulfate" },
  { text: "En la Jarra del Buen Beber, el agua simple es la bebida principal del día.", source: "Jarra del Buen Beber (SEP)",
    url: "https://nuevaescuelamexicana.sep.gob.mx/contenido/recurso/conoces-la-jarra-del-buen-beber/" },
];
