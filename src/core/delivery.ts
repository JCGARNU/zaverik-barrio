import type { Tx } from "@/lib/db";
import type { Business } from "./business";
import { DomainError } from "./errors";
import { getOrder, listOrdersForDate, type OrderView } from "./orders";

const OPEN = ["scheduled", "assigned", "out_for_delivery"];

async function audit(tx: Tx, businessId: string, orderId: string, action: string, userId: string, data: object = {}) {
  await tx.query(
    `INSERT INTO audit_events (business_id, entity, entity_id, action, actor_type, actor_id, data)
     VALUES ($1, 'order', $2, $3, 'user', $4, $5)`, [businessId, orderId, action, userId, JSON.stringify(data)]);
}

async function lockOrder(tx: Tx, orderId: string) {
  const { rows } = await tx.query(
    "SELECT id, delivery_status, driver_id, units, total_cents, payment_method, customer_id FROM orders WHERE id = $1 FOR UPDATE",
    [orderId]);
  if (!rows[0]) throw new DomainError("not_found", "Pedido no encontrado.");
  return rows[0];
}

/** Ruta del día: lo asignado a este repartidor y lo que nadie ha tomado. */
export async function routeForDriver(tx: Tx, date: string, driverId: string): Promise<{ mine: OrderView[]; free: OrderView[]; done: OrderView[] }> {
  const all = (await listOrdersForDate(tx, date)).filter((o) => o.delivery_status !== "cancelled");
  return {
    mine: all.filter((o) => o.driver_id === driverId && OPEN.includes(o.delivery_status)),
    free: all.filter((o) => !o.driver_id && OPEN.includes(o.delivery_status)),
    done: all.filter((o) => o.driver_id === driverId && !OPEN.includes(o.delivery_status)),
  };
}

export async function takeOrder(tx: Tx, business: Business, orderId: string, userId: string): Promise<void> {
  const o = await lockOrder(tx, orderId);
  if (!OPEN.includes(o.delivery_status)) throw new DomainError("too_late", "Ese pedido ya se cerró.");
  if (o.driver_id && o.driver_id !== userId) throw new DomainError("not_allowed", "Otro repartidor ya tomó este pedido.");
  if (o.driver_id === userId) return;
  await tx.query(
    "UPDATE orders SET driver_id = $2, delivery_status = CASE WHEN delivery_status = 'scheduled' THEN 'assigned' ELSE delivery_status END WHERE id = $1",
    [orderId, userId]);
  await audit(tx, business.id, orderId, "assigned", userId);
}

export async function markOnTheWay(tx: Tx, business: Business, orderId: string, userId: string): Promise<OrderView> {
  const o = await lockOrder(tx, orderId);
  if (!OPEN.includes(o.delivery_status)) throw new DomainError("too_late", "Ese pedido ya se cerró.");
  if (o.driver_id && o.driver_id !== userId) throw new DomainError("not_allowed", "Este pedido es de otro repartidor.");
  if (o.delivery_status !== "out_for_delivery") {
    await tx.query(
      "UPDATE orders SET driver_id = $2, delivery_status = 'out_for_delivery', on_the_way_at = now() WHERE id = $1", [orderId, userId]);
    await audit(tx, business.id, orderId, "out_for_delivery", userId);
  }
  return (await getOrder(tx, orderId))!;
}

export type CloseInput = { deliveredUnits: number; emptiesReceived: number; cashReceivedCents: number };

/**
 * Cierre en la puerta: cuántos garrafones se entregaron, cuántos vacíos se recogieron y cuánto efectivo.
 * Actualiza los envases que el cliente tiene prestados. Repetirlo no altera saldos.
 */
export async function closeDelivery(tx: Tx, business: Business, orderId: string, userId: string, input: CloseInput): Promise<OrderView> {
  const o = await lockOrder(tx, orderId);
  if (["delivered", "partial"].includes(o.delivery_status)) return (await getOrder(tx, orderId))!;
  if (!OPEN.includes(o.delivery_status)) throw new DomainError("too_late", "Ese pedido ya se cerró.");
  if (o.driver_id && o.driver_id !== userId) throw new DomainError("not_allowed", "Este pedido es de otro repartidor.");

  const delivered = Math.floor(Number(input.deliveredUnits));
  const empties = Math.floor(Number(input.emptiesReceived));
  const cash = Math.round(Number(input.cashReceivedCents) || 0);
  if (!(delivered >= 1 && delivered <= o.units)) throw new DomainError("invalid_input", `Entregados: de 1 a ${o.units}.`);
  if (!(empties >= 0 && empties <= 50)) throw new DomainError("invalid_input", "Revisa los vacíos recibidos.");
  if (cash < 0) throw new DomainError("invalid_input", "Revisa el efectivo recibido.");

  // Garrafones retornables entregados (los no retornables no generan préstamo).
  const { rows: items } = await tx.query(
    `SELECT i.id, i.qty, p.returnable FROM order_items i JOIN products p ON p.id = i.product_id
     WHERE i.order_id = $1 ORDER BY p.returnable DESC, i.qty DESC`, [orderId]);
  let left = delivered, returnableDelivered = 0, emptiesLeft = empties;
  for (const it of items) {
    const d = Math.min(it.qty, left);
    left -= d;
    if (it.returnable) returnableDelivered += d;
    const r = it.returnable ? Math.min(emptiesLeft, d) : 0;
    emptiesLeft -= r;
    await tx.query("UPDATE order_items SET delivered_qty = $2, returned_empties = $3 WHERE id = $1", [it.id, d, r]);
  }

  const status = delivered < o.units ? "partial" : "delivered";
  const payment = o.payment_method === "cash" ? (cash > 0 ? "cash_received" : "pending") : undefined;
  await tx.query(
    `UPDATE orders SET delivery_status = $2, payment_status = coalesce($3, payment_status), driver_id = coalesce(driver_id, $4),
       delivered_at = now(), delivered_by = $4, cash_received_cents = $5, empties_received = $6
     WHERE id = $1`, [orderId, status, payment ?? null, userId, o.payment_method === "cash" ? cash : 0, empties]);
  await tx.query(
    "UPDATE customers SET units_lent = greatest(0, units_lent + $2 - $3) WHERE id = $1",
    [o.customer_id, returnableDelivered, empties]);
  await audit(tx, business.id, orderId, status, userId, { delivered, empties, cash_cents: cash });
  return (await getOrder(tx, orderId))!;
}

export async function failDelivery(tx: Tx, business: Business, orderId: string, userId: string, reason: string): Promise<void> {
  const o = await lockOrder(tx, orderId);
  if (!OPEN.includes(o.delivery_status)) throw new DomainError("too_late", "Ese pedido ya se cerró.");
  const why = String(reason ?? "").trim().slice(0, 200) || "Sin especificar";
  await tx.query(
    "UPDATE orders SET delivery_status = 'failed', failure_reason = $2, driver_id = coalesce(driver_id, $3) WHERE id = $1",
    [orderId, why, userId]);
  await audit(tx, business.id, orderId, "failed", userId, { reason: why });
}

export type DaySummary = {
  delivered: number; pending: number; units: number; empties: number; cashCents: number; failed: number;
};

/** Corte del día del repartidor: entregas, garrafones, vacíos y efectivo que debe entregar. */
export async function driverDaySummary(tx: Tx, date: string, driverId: string): Promise<DaySummary> {
  const { rows } = await tx.query(
    `SELECT
       count(*) FILTER (WHERE delivery_status IN ('delivered','partial'))::int AS delivered,
       count(*) FILTER (WHERE delivery_status IN ('scheduled','assigned','out_for_delivery'))::int AS pending,
       count(*) FILTER (WHERE delivery_status = 'failed')::int AS failed,
       coalesce(sum((SELECT sum(coalesce(i.delivered_qty,0)) FROM order_items i WHERE i.order_id = o.id))
         FILTER (WHERE delivery_status IN ('delivered','partial')),0)::int AS units,
       coalesce(sum(empties_received) FILTER (WHERE delivery_status IN ('delivered','partial')),0)::int AS empties,
       coalesce(sum(cash_received_cents) FILTER (WHERE delivery_status IN ('delivered','partial')),0)::int AS cash
     FROM orders o WHERE delivery_date = $1 AND driver_id = $2`, [date, driverId]);
  const r = rows[0];
  return { delivered: r.delivered, pending: r.pending, units: r.units, empties: r.empties, cashCents: r.cash, failed: r.failed };
}
