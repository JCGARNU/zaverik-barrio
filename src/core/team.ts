import type { Tx } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import type { Business } from "./business";
import { normalizePhone } from "./customers";
import { DomainError } from "./errors";
import { listOrdersForDate, type OrderView } from "./orders";

const OPEN = ["scheduled", "assigned", "out_for_delivery"];

export type DriverView = {
  id: string; name: string; email: string; phone: string | null; active: boolean;
  neighborhoods: { id: string; name: string }[];
  today: { assigned: number; delivered: number; units: number; cashCents: number };
};

/** Repartidores del negocio con sus colonias y cómo van hoy. */
export async function listDrivers(tx: Tx, today: string): Promise<DriverView[]> {
  const { rows } = await tx.query(
    `SELECT u.id, u.name, u.email, u.phone, u.active,
       coalesce((SELECT json_agg(json_build_object('id', n.id, 'name', n.name) ORDER BY n.name) FROM neighborhoods n WHERE n.driver_id = u.id), '[]') AS neighborhoods,
       (SELECT count(*)::int FROM orders o WHERE o.driver_id = u.id AND o.delivery_date = $1 AND o.delivery_status IN ('scheduled','assigned','out_for_delivery')) AS assigned,
       (SELECT count(*)::int FROM orders o WHERE o.driver_id = u.id AND o.delivery_date = $1 AND o.delivery_status IN ('delivered','partial')) AS delivered,
       (SELECT coalesce(sum(i.delivered_qty),0)::int FROM orders o JOIN order_items i ON i.order_id = o.id
          WHERE o.driver_id = u.id AND o.delivery_date = $1 AND o.delivery_status IN ('delivered','partial')) AS units,
       (SELECT coalesce(sum(o.cash_received_cents),0)::int FROM orders o WHERE o.driver_id = u.id AND o.delivery_date = $1) AS cash
     FROM app_users u WHERE u.role = 'driver' ORDER BY u.active DESC, u.name`, [today]);
  return rows.map((r: any) => ({
    id: r.id, name: r.name, email: r.email, phone: r.phone, active: r.active, neighborhoods: r.neighborhoods,
    today: { assigned: r.assigned, delivered: r.delivered, units: r.units, cashCents: r.cash },
  }));
}

/** Alta de repartidor: entra con su correo y contraseña y ve solo la vista de reparto. */
export async function createDriver(tx: Tx, business: Business, input: { name: string; email: string; phone?: string; password: string }): Promise<string> {
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const email = String(input.email ?? "").trim().toLowerCase();
  const phone = input.phone ? normalizePhone(input.phone) : "";
  const password = String(input.password ?? "");
  if (name.length < 2) throw new DomainError("invalid_input", "Escribe el nombre del repartidor.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DomainError("invalid_input", "Escribe un correo válido.");
  if (phone && !/^[0-9]{10}$/.test(phone)) throw new DomainError("invalid_input", "El teléfono tiene 10 dígitos.");
  if (password.length < 6) throw new DomainError("invalid_input", "La contraseña debe tener al menos 6 caracteres.");
  try {
    const { rows } = await tx.query(
      `INSERT INTO app_users (business_id, name, email, phone, role, password_hash) VALUES ($1, $2, $3, $4, 'driver', $5) RETURNING id`,
      [business.id, name, email, phone || null, hashPassword(password)]);
    return rows[0].id;
  } catch (e: any) {
    if (e?.code === "23505") throw new DomainError("invalid_input", "Ese correo ya está en uso. Usa otro.");
    throw e;
  }
}

/**
 * Baja o reactivación. Al dar de baja, sus pedidos pendientes regresan a "pendientes de asignar"
 * y sus colonias quedan sin repartidor. Devuelve cuántos pedidos se liberaron.
 */
export async function setDriverActive(tx: Tx, driverId: string, active: boolean, today: string): Promise<number> {
  const { rowCount } = await tx.query("UPDATE app_users SET active = $2 WHERE id = $1 AND role = 'driver'", [driverId, active]);
  if (!rowCount) throw new DomainError("not_found", "Repartidor no encontrado.");
  if (active) return 0;
  await tx.query("UPDATE neighborhoods SET driver_id = NULL WHERE driver_id = $1", [driverId]);
  const r = await tx.query(
    `UPDATE orders SET driver_id = NULL, delivery_status = 'scheduled'
     WHERE driver_id = $1 AND delivery_date >= $2 AND delivery_status IN ('scheduled','assigned')`, [driverId, today]);
  return r.rowCount ?? 0;
}

/** Repartidor que atiende una colonia (sus alertas y sugerencia al asignar). */
export async function setNeighborhoodDriver(tx: Tx, neighborhoodId: string, driverId: string | null): Promise<void> {
  if (driverId) {
    const { rows } = await tx.query("SELECT 1 FROM app_users WHERE id = $1 AND role = 'driver' AND active", [driverId]);
    if (!rows[0]) throw new DomainError("invalid_input", "Ese repartidor no está activo.");
  }
  const { rowCount } = await tx.query("UPDATE neighborhoods SET driver_id = $2 WHERE id = $1", [neighborhoodId, driverId]);
  if (!rowCount) throw new DomainError("not_found", "Colonia no encontrada.");
}

/** El dueño asigna (o cambia) el repartidor de un pedido que aún no sale. */
export async function assignOrder(tx: Tx, business: Business, orderId: string, driverId: string, userId: string): Promise<void> {
  const { rows } = await tx.query("SELECT delivery_status, driver_id FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
  const o = rows[0];
  if (!o) throw new DomainError("not_found", "Pedido no encontrado.");
  if (!["scheduled", "assigned"].includes(o.delivery_status)) throw new DomainError("too_late", "Ese pedido ya salió o ya se cerró.");
  const { rows: d } = await tx.query("SELECT 1 FROM app_users WHERE id = $1 AND role = 'driver' AND active", [driverId]);
  if (!d[0]) throw new DomainError("invalid_input", "Ese repartidor no está activo.");
  await tx.query("UPDATE orders SET driver_id = $2, delivery_status = 'assigned' WHERE id = $1", [orderId, driverId]);
  await tx.query(
    `INSERT INTO audit_events (business_id, entity, entity_id, action, actor_type, actor_id, data)
     VALUES ($1, 'order', $2, 'assigned', 'user', $3, $4)`, [business.id, orderId, userId, JSON.stringify({ driver_id: driverId })]);
}

export type PendingOrder = OrderView & { suggested_driver_id: string | null };

/** Pedidos sin repartidor de hoy en adelante, con el repartidor sugerido por colonia. */
export async function listUnassigned(tx: Tx, fromDate: string, days = 7): Promise<PendingOrder[]> {
  const { rows } = await tx.query(
    `SELECT to_char(d, 'YYYY-MM-DD') AS date FROM generate_series($1::date, $1::date + $2::int, interval '1 day') d`, [fromDate, days]);
  const { rows: hoods } = await tx.query("SELECT id, driver_id FROM neighborhoods");
  const sug = new Map(hoods.map((h: any) => [h.id, h.driver_id]));
  const out: PendingOrder[] = [];
  for (const { date } of rows) {
    for (const o of await listOrdersForDate(tx, date)) {
      if (!o.driver_id && o.delivery_status === "scheduled") out.push({ ...o, suggested_driver_id: (sug.get(o.neighborhood_id) as string) ?? null });
    }
  }
  return out;
}

export type DayTotals = { trips: number; units: number };

/** Viajes y garrafones por día: programados (pendientes) y entregados. Con driverId, los suyos y los libres. */
export async function scheduleByDay(tx: Tx, from: string, days: number, driverId?: string | null): Promise<{ date: string; scheduled: DayTotals; delivered: DayTotals }[]> {
  const params: unknown[] = [from, days - 1];
  let mine = "", minePending = "";
  if (driverId) {
    params.push(driverId);
    mine = "AND o.driver_id = $3";
    minePending = "AND (o.driver_id = $3 OR o.driver_id IS NULL)";
  }
  const { rows } = await tx.query(
    `SELECT to_char(d, 'YYYY-MM-DD') AS date,
       (SELECT count(*)::int FROM orders o WHERE o.delivery_date = d::date AND o.delivery_status IN ('scheduled','assigned','out_for_delivery') ${minePending}) AS s_trips,
       (SELECT coalesce(sum(o.units),0)::int FROM orders o WHERE o.delivery_date = d::date AND o.delivery_status IN ('scheduled','assigned','out_for_delivery') ${minePending}) AS s_units,
       (SELECT count(*)::int FROM orders o WHERE o.delivery_date = d::date AND o.delivery_status IN ('delivered','partial') ${mine}) AS d_trips,
       (SELECT coalesce(sum(i.delivered_qty),0)::int FROM orders o JOIN order_items i ON i.order_id = o.id
          WHERE o.delivery_date = d::date AND o.delivery_status IN ('delivered','partial') ${mine}) AS d_units
     FROM generate_series($1::date, $1::date + $2::int, interval '1 day') d ORDER BY d`, params);
  return rows.map((r: any) => ({ date: r.date, scheduled: { trips: r.s_trips, units: r.s_units }, delivered: { trips: r.d_trips, units: r.d_units } }));
}

export type DayReport = {
  orders: number; units: number; delivered: number; deliveredUnits: number; pending: number; failed: number; cancelled: number;
  emptiesReceived: number; cashCents: number; transferCents: number; pendingPaymentCents: number; newCustomers: number;
  byDriver: { name: string; delivered: number; units: number; cashCents: number; pending: number }[];
  byNeighborhood: { name: string; orders: number; units: number }[];
};

/** Resumen del día para el dueño. */
export async function dayReport(tx: Tx, date: string, timezone: string): Promise<DayReport> {
  const { rows: [t] } = await tx.query(
    `SELECT
       count(*) FILTER (WHERE delivery_status <> 'cancelled')::int AS orders,
       coalesce(sum(units) FILTER (WHERE delivery_status <> 'cancelled'),0)::int AS units,
       count(*) FILTER (WHERE delivery_status IN ('delivered','partial'))::int AS delivered,
       coalesce(sum((SELECT sum(coalesce(i.delivered_qty,0)) FROM order_items i WHERE i.order_id = o.id)) FILTER (WHERE delivery_status IN ('delivered','partial')),0)::int AS delivered_units,
       count(*) FILTER (WHERE delivery_status IN ('scheduled','assigned','out_for_delivery'))::int AS pending,
       count(*) FILTER (WHERE delivery_status = 'failed')::int AS failed,
       count(*) FILTER (WHERE delivery_status = 'cancelled')::int AS cancelled,
       coalesce(sum(empties_received),0)::int AS empties,
       coalesce(sum(cash_received_cents),0)::int AS cash,
       coalesce(sum(total_cents) FILTER (WHERE payment_method = 'transfer' AND payment_status = 'transfer_confirmed'),0)::int AS transfer,
       coalesce(sum(total_cents) FILTER (WHERE delivery_status IN ('delivered','partial') AND payment_status IN ('pending','transfer_pending')),0)::int AS pending_pay
     FROM orders o WHERE delivery_date = $1`, [date]);
  const { rows: [nc] } = await tx.query(
    "SELECT count(*)::int AS n FROM customers WHERE (created_at AT TIME ZONE $2)::date = $1::date", [date, timezone]);
  const { rows: byDriver } = await tx.query(
    `SELECT coalesce(u.name, 'Sin asignar') AS name,
       count(*) FILTER (WHERE o.delivery_status IN ('delivered','partial'))::int AS delivered,
       coalesce(sum((SELECT sum(coalesce(i.delivered_qty,0)) FROM order_items i WHERE i.order_id = o.id)) FILTER (WHERE o.delivery_status IN ('delivered','partial')),0)::int AS units,
       coalesce(sum(o.cash_received_cents),0)::int AS cash,
       count(*) FILTER (WHERE o.delivery_status IN ('scheduled','assigned','out_for_delivery'))::int AS pending
     FROM orders o LEFT JOIN app_users u ON u.id = o.driver_id
     WHERE o.delivery_date = $1 AND o.delivery_status <> 'cancelled' GROUP BY u.name ORDER BY u.name NULLS LAST`, [date]);
  const { rows: byHood } = await tx.query(
    `SELECT n.name, count(*)::int AS orders, sum(o.units)::int AS units
     FROM orders o JOIN addresses a ON a.id = o.address_id JOIN neighborhoods n ON n.id = a.neighborhood_id
     WHERE o.delivery_date = $1 AND o.delivery_status <> 'cancelled' GROUP BY n.name ORDER BY count(*) DESC`, [date]);
  return {
    orders: t.orders, units: t.units, delivered: t.delivered, deliveredUnits: t.delivered_units, pending: t.pending,
    failed: t.failed, cancelled: t.cancelled, emptiesReceived: t.empties, cashCents: t.cash, transferCents: t.transfer,
    pendingPaymentCents: t.pending_pay, newCustomers: nc.n,
    byDriver: byDriver.map((r: any) => ({ name: r.name, delivered: r.delivered, units: r.units, cashCents: r.cash, pending: r.pending })),
    byNeighborhood: byHood,
  };
}

export { OPEN as OPEN_STATUSES };
