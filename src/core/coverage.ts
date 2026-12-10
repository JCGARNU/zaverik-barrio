import type { Tx } from "@/lib/db";
import { localNow } from "@/lib/format";
import type { Business } from "./business";
import { normalizePhone } from "./customers";
import { DomainError } from "./errors";
import { findSettlement, lookupPostalCode } from "./postal";

export type WindowInput = { weekdays: number[]; start: string; end: string; maxOrders?: number | null };

export type NeighborhoodAdmin = {
  id: string; name: string; postal_code: string | null; delivery_fee_cents: number; active: boolean;
  municipality: string | null; settlement_kind: string | null; driver_id: string | null; driver_name: string | null;
  customers: number;
  windows: { start: string; end: string; max_orders: number | null; weekdays: number[] }[];
};

export async function listNeighborhoodsAdmin(tx: Tx): Promise<NeighborhoodAdmin[]> {
  const { rows } = await tx.query(
    `SELECT n.id, n.name, n.postal_code, n.delivery_fee_cents, n.active, n.municipality, n.settlement_kind,
            n.driver_id, u.name AS driver_name,
            (SELECT count(DISTINCT a.customer_id)::int FROM addresses a WHERE a.neighborhood_id = n.id) AS customers
     FROM neighborhoods n LEFT JOIN app_users u ON u.id = n.driver_id ORDER BY n.active DESC, n.sort, n.name`);
  const { rows: t } = await tx.query(
    `SELECT neighborhood_id, to_char(start_time,'HH24:MI') AS start, to_char(end_time,'HH24:MI') AS end, max_orders,
            array_agg(weekday ORDER BY weekday) AS weekdays
     FROM window_templates WHERE active GROUP BY neighborhood_id, start_time, end_time, max_orders ORDER BY start_time`);
  return rows.map((n: any) => ({ ...n, windows: t.filter((w: any) => w.neighborhood_id === n.id)
    .map((w: any) => ({ start: w.start, end: w.end, max_orders: w.max_orders, weekdays: w.weekdays })) }));
}

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** Alta o edición de una colonia con su horario semanal. */
export async function saveNeighborhood(tx: Tx, business: Business, input: {
  id?: string | null; name: string; postalCode?: string | null; feeCents: number; active: boolean; windows: WindowInput[];
}): Promise<string> {
  let name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const cp = String(input.postalCode ?? "").trim();
  const fee = Math.max(0, Math.round(Number(input.feeCents) || 0));
  if (!/^[0-9]{5}$/.test(cp)) throw new DomainError("invalid_input", "Escribe el código postal (5 dígitos).");
  if (name.length < 2) throw new DomainError("invalid_input", "Elige la colonia.");
  // Solo colonias reales: el nombre debe existir en ese código postal según SEPOMEX.
  const real = await findSettlement(cp, name);
  if (!real) {
    if (!(await lookupPostalCode(cp))) throw new DomainError("invalid_input", `El código postal ${cp} no existe. Revísalo.`);
    throw new DomainError("invalid_input", `"${name}" no está en el código postal ${cp}. Elige una colonia de la lista.`);
  }
  name = real.name;
  const windows = (input.windows ?? []).filter((w) => w.weekdays?.length);
  for (const w of windows) {
    if (!HHMM.test(w.start) || !HHMM.test(w.end) || w.end <= w.start) {
      throw new DomainError("invalid_input", "Revisa los horarios: la hora de fin debe ser después de la de inicio.");
    }
  }
  if (input.active && windows.length === 0) throw new DomainError("invalid_input", "Agrega al menos un horario de entrega.");

  let id = input.id ?? null;
  try {
    if (id) {
      const { rowCount } = await tx.query(
        `UPDATE neighborhoods SET name = $2, postal_code = $3, delivery_fee_cents = $4, active = $5, municipality = $6, settlement_kind = $7
         WHERE id = $1`,
        [id, name, cp, fee, input.active, real.info.municipality, real.kind]);
      if (!rowCount) throw new DomainError("not_found", "Colonia no encontrada.");
    } else {
      const { rows } = await tx.query(
        `INSERT INTO neighborhoods (business_id, name, postal_code, delivery_fee_cents, active, sort, municipality, settlement_kind)
         VALUES ($1, $2, $3, $4, $5, (SELECT coalesce(max(sort), 0) + 1 FROM neighborhoods), $6, $7) RETURNING id`,
        [business.id, name, cp, fee, input.active, real.info.municipality, real.kind]);
      id = rows[0].id as string;
    }
  } catch (e: any) {
    if (e?.code === "23505") throw new DomainError("invalid_input", "Ya tienes una colonia con ese nombre.");
    throw e;
  }

  await tx.query("DELETE FROM window_templates WHERE neighborhood_id = $1", [id]);
  for (const w of windows) {
    for (const d of [...new Set(w.weekdays)].filter((d) => d >= 0 && d <= 6)) {
      await tx.query(
        `INSERT INTO window_templates (business_id, neighborhood_id, weekday, start_time, end_time, max_orders)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (neighborhood_id, weekday, start_time) DO NOTHING`,
        [business.id, id, d, w.start, w.end, w.maxOrders && w.maxOrders > 0 ? Math.floor(w.maxOrders) : null]);
    }
  }
  // Ventanas ya generadas a futuro: se alinean al horario nuevo. Las que ya tienen pedidos se respetan.
  const today = localNow(business.timezone).date;
  await tx.query(
    `UPDATE slots s SET
       closed = (t.id IS NULL),
       end_time = coalesce(t.end_time, s.end_time),
       max_orders = CASE WHEN t.id IS NULL THEN s.max_orders ELSE t.max_orders END
     FROM slots s2 LEFT JOIN window_templates t
       ON t.neighborhood_id = s2.neighborhood_id AND t.weekday = extract(dow FROM s2.date) AND t.start_time = s2.start_time AND t.active
     WHERE s.id = s2.id AND s.neighborhood_id = $1 AND s.date >= $2 AND s.reserved_orders = 0`,
    [id, today]);
  return id!;
}

export async function addCoverageRequest(tx: Tx, business: Business, input: {
  phone: string; postalCode?: string | null; colonia: string; name?: string | null;
}): Promise<void> {
  const phone = normalizePhone(input.phone);
  const colonia = String(input.colonia ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const cp = String(input.postalCode ?? "").trim() || null;
  if (!/^[0-9]{10}$/.test(phone)) throw new DomainError("invalid_input", "Escribe un teléfono de 10 dígitos.");
  if (colonia.length < 2) throw new DomainError("invalid_input", "Escribe el nombre de tu colonia.");
  if (cp && !/^[0-9]{5}$/.test(cp)) throw new DomainError("invalid_input", "El código postal tiene 5 dígitos.");
  const official = cp ? (await findSettlement(cp, colonia))?.name : undefined;
  await tx.query(
    `INSERT INTO coverage_requests (business_id, phone, postal_code, colonia, name) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (business_id, phone, colonia) DO NOTHING`,
    [business.id, phone, cp, official ?? colonia, String(input.name ?? "").trim().slice(0, 80) || null]);
}

export type CoverageDemand = { colonia: string; postal_code: string | null; requests: number; last_at: string };

/** Colonias que piden los vecinos, agrupadas (sin importar mayúsculas o acentos de más). */
export async function listCoverageDemand(tx: Tx): Promise<CoverageDemand[]> {
  const { rows } = await tx.query(
    `SELECT min(colonia) AS colonia, max(postal_code) AS postal_code, count(*)::int AS requests, max(created_at) AS last_at
     FROM coverage_requests WHERE resolved_at IS NULL
     GROUP BY lower(colonia) ORDER BY count(*) DESC, max(created_at) DESC`);
  return rows;
}

export async function resolveCoverage(tx: Tx, colonia: string): Promise<number> {
  const { rowCount } = await tx.query(
    "UPDATE coverage_requests SET resolved_at = now() WHERE lower(colonia) = lower($1) AND resolved_at IS NULL", [colonia]);
  return rowCount ?? 0;
}

/** Teléfonos en espera de una colonia (para avisarles cuando se abra la ruta). */
export async function coveragePhones(tx: Tx, colonia: string): Promise<{ phone: string; name: string | null }[]> {
  const { rows } = await tx.query(
    "SELECT phone, name FROM coverage_requests WHERE lower(colonia) = lower($1) ORDER BY created_at", [colonia]);
  return rows;
}
