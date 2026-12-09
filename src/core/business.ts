import type { Tx } from "@/lib/db";

export type BusinessSettings = {
  /** Minutos mínimos entre ahora y el inicio de una ventana para poder reservarla. */
  minLeadMinutes: number;
  /** Días hacia adelante que se ofrecen en "Programar entrega". */
  bookingHorizonDays: number;
  /** Horas antes del inicio de la ventana en que se cierra reprogramar o cancelar. */
  changeCutoffHours: number;
  /** Política de depósito: por envase prestado o sin depósito. */
  depositPolicy: "per_unit_lent" | "none";
  /** Texto corto del aviso de privacidad (enlace al completo). */
  privacyNoticeUrl?: string;
};

export const DEFAULT_SETTINGS: BusinessSettings = {
  minLeadMinutes: 60,
  bookingHorizonDays: 14,
  changeCutoffHours: 2,
  depositPolicy: "per_unit_lent",
};

export type Business = {
  id: string;
  slug: string;
  vertical: string;
  name: string;
  tagline: string | null;
  logo_url: string | null;
  primary_color: string;
  phone: string | null;
  timezone: string;
  folio_prefix: string;
  settings: BusinessSettings;
};

const COLS = "id, slug, vertical, name, tagline, logo_url, primary_color, phone, timezone, folio_prefix, settings";

function hydrate(row: any): Business {
  return { ...row, settings: { ...DEFAULT_SETTINGS, ...(row.settings ?? {}) } };
}

export async function getBusinessBySlug(tx: Tx, slug: string): Promise<Business | null> {
  const { rows } = await tx.query(`SELECT ${COLS} FROM businesses WHERE slug = $1`, [slug]);
  return rows[0] ? hydrate(rows[0]) : null;
}

export async function getBusinessById(tx: Tx, id: string): Promise<Business | null> {
  const { rows } = await tx.query(`SELECT ${COLS} FROM businesses WHERE id = $1`, [id]);
  return rows[0] ? hydrate(rows[0]) : null;
}

export type Neighborhood = { id: string; name: string; delivery_fee_cents: number };
export type Product = { id: string; name: string; liters: number; price_cents: number; returnable: boolean; deposit_cents: number };

export async function listNeighborhoods(tx: Tx): Promise<Neighborhood[]> {
  const { rows } = await tx.query(
    "SELECT id, name, delivery_fee_cents FROM neighborhoods WHERE active ORDER BY sort, name");
  return rows;
}

export async function listProducts(tx: Tx): Promise<Product[]> {
  const { rows } = await tx.query(
    "SELECT id, name, liters, price_cents, returnable, deposit_cents FROM products WHERE active ORDER BY sort, name");
  return rows;
}
