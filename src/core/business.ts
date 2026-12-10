import { DomainError } from "./errors";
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
  whatsapp: string | null;
  timezone: string;
  folio_prefix: string;
  settings: BusinessSettings;
};

const COLS = "id, slug, vertical, name, tagline, logo_url, primary_color, phone, whatsapp, timezone, folio_prefix, settings";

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

export type Neighborhood = { id: string; name: string; delivery_fee_cents: number; postal_code: string | null };
export type Product = { id: string; name: string; liters: number; price_cents: number; returnable: boolean; deposit_cents: number };

export async function listNeighborhoods(tx: Tx): Promise<Neighborhood[]> {
  const { rows } = await tx.query(
    "SELECT id, name, delivery_fee_cents, postal_code FROM neighborhoods WHERE active ORDER BY sort, name");
  return rows;
}

export async function listProducts(tx: Tx): Promise<Product[]> {
  const { rows } = await tx.query(
    "SELECT id, name, liters, price_cents, returnable, deposit_cents FROM products WHERE active ORDER BY sort, name");
  return rows;
}

export type BusinessProfileInput = { name: string; tagline: string; phone: string; whatsapp: string; primaryColor: string; logoUrl: string };

/** Datos públicos del negocio que el dueño edita desde el panel. */
export async function updateBusinessProfile(tx: Tx, businessId: string, input: BusinessProfileInput): Promise<void> {
  const digits = (v: string) => String(v ?? "").replace(/\D/g, "").replace(/^52(?=\d{10}$)/, "");
  const name = String(input.name ?? "").trim().slice(0, 80);
  const phone = digits(input.phone) || null;
  const whatsapp = digits(input.whatsapp) || null;
  const color = /^#[0-9a-fA-F]{6}$/.test(input.primaryColor) ? input.primaryColor : "#0b6bcb";
  const logo = String(input.logoUrl ?? "").trim();
  if (name.length < 2) throw new DomainError("invalid_input", "Escribe el nombre del negocio.");
  if (phone && !/^[0-9]{10}$/.test(phone)) throw new DomainError("invalid_input", "El teléfono debe tener 10 dígitos.");
  if (whatsapp && !/^[0-9]{10}$/.test(whatsapp)) throw new DomainError("invalid_input", "El WhatsApp debe tener 10 dígitos.");
  if (logo && !/^https:\/\/[^\s"'<>]+$/.test(logo)) throw new DomainError("invalid_input", "La liga del logo debe empezar con https://");
  await tx.query(
    `UPDATE businesses SET name = $2, tagline = $3, phone = $4, whatsapp = $5, primary_color = $6, logo_url = $7 WHERE id = $1`,
    [businessId, name, String(input.tagline ?? "").trim().slice(0, 120) || null, phone, whatsapp, color, logo || null]);
}
