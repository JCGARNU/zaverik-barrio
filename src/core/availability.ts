import type { Tx } from "@/lib/db";
import { addDays, localNow, timeToMinutes } from "@/lib/format";
import type { Business } from "./business";

export type SlotView = {
  id: string;
  neighborhood_id: string;
  date: string;
  start_time: string;
  end_time: string;
  max_orders: number | null;
  max_units: number | null;
  reserved_orders: number;
  reserved_units: number;
  closed: boolean;
  /** true si admite un pedido de `units` garrafones ahora mismo */
  bookable: boolean;
  /** motivo cuando no es reservable */
  reason?: "full" | "closed" | "past";
};

/** Genera (sin duplicar) las ventanas concretas a partir de la plantilla semanal. */
export async function ensureSlots(tx: Tx, business: Business, fromDate: string, days: number): Promise<void> {
  const dates = Array.from({ length: days }, (_, i) => addDays(fromDate, i));
  await tx.query(
    `INSERT INTO slots (business_id, neighborhood_id, date, start_time, end_time, max_orders, max_units)
     SELECT t.business_id, t.neighborhood_id, d.date, t.start_time, t.end_time, t.max_orders, t.max_units
     FROM window_templates t
     JOIN neighborhoods n ON n.id = t.neighborhood_id AND n.active
     JOIN unnest($1::date[]) AS d(date) ON extract(dow FROM d.date) = t.weekday
     WHERE t.active
       AND NOT EXISTS (SELECT 1 FROM blocked_dates b
                       WHERE b.date = d.date AND (b.neighborhood_id IS NULL OR b.neighborhood_id = t.neighborhood_id))
     ON CONFLICT (neighborhood_id, date, start_time) DO NOTHING`,
    [dates],
  );
}

export function evaluateSlot(row: Omit<SlotView, "bookable" | "reason">, business: Business, units: number, now = new Date()): SlotView {
  const local = localNow(business.timezone, now);
  const startsIn = row.date === local.date
    ? timeToMinutes(row.start_time) - local.minutes
    : row.date > local.date ? Infinity : -Infinity;
  if (startsIn < business.settings.minLeadMinutes) return { ...row, bookable: false, reason: "past" };
  if (row.closed) return { ...row, bookable: false, reason: "closed" };
  const ordersOk = row.max_orders == null || row.reserved_orders + 1 <= row.max_orders;
  const unitsOk = row.max_units == null || row.reserved_units + units <= row.max_units;
  if (!ordersOk || !unitsOk) return { ...row, bookable: false, reason: "full" };
  return { ...row, bookable: true };
}

const SLOT_COLS = "id, neighborhood_id, date, start_time, end_time, max_orders, max_units, reserved_orders, reserved_units, closed";

export async function listSlots(
  tx: Tx, business: Business,
  opts: { neighborhoodId: string; units: number; fromDate?: string; days?: number; now?: Date },
): Promise<SlotView[]> {
  const today = localNow(business.timezone, opts.now).date;
  const from = opts.fromDate && opts.fromDate > today ? opts.fromDate : today;
  const days = opts.days ?? business.settings.bookingHorizonDays;
  await ensureSlots(tx, business, from, days);
  const { rows } = await tx.query(
    `SELECT ${SLOT_COLS} FROM slots
     WHERE neighborhood_id = $1 AND date >= $2 AND date < $3::date + $4::int
     ORDER BY date, start_time`,
    [opts.neighborhoodId, from, from, days],
  );
  return rows.map((r) => evaluateSlot(r, business, opts.units, opts.now));
}

/** Primera ventana con cupo para la colonia (acción "Pedir agua"). */
export async function firstAvailableSlot(
  tx: Tx, business: Business, neighborhoodId: string, units: number, now?: Date,
): Promise<SlotView | null> {
  const slots = await listSlots(tx, business, { neighborhoodId, units, now });
  return slots.find((s) => s.bookable) ?? null;
}

export async function lockSlot(tx: Tx, slotId: string) {
  const { rows } = await tx.query(`SELECT ${SLOT_COLS} FROM slots WHERE id = $1 FOR UPDATE`, [slotId]);
  return rows[0] as Omit<SlotView, "bookable" | "reason"> | undefined;
}

