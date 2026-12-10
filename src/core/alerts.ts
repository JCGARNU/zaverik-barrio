import type { Tx } from "@/lib/db";
import type { Business } from "./business";
import { DomainError } from "./errors";

/**
 * Alertas de recompra.
 *
 * Cada cuánto pide un cliente:
 *  1. Lo que declaró el cliente o anotó el repartidor/dueño (reorder_days), si existe.
 *  2. Si no, el promedio de días entre sus entregas (mínimo dos entregas).
 * Fecha en que le toca = última entrega (o el día que se anotó el hábito) + esos días.
 * La alerta aparece un día antes y queda en rojo hasta que el repartidor o el dueño dan OK.
 * Si el cliente hace un pedido, la alerta se cierra sola.
 */

const OPEN_ORDER = "('scheduled','assigned','out_for_delivery')";

export type AlertView = {
  id: string; customer_id: string; customer_name: string; customer_phone: string;
  due_date: string; cycle_days: number; cycle_source: "declared" | "history" | "household";
  usual_units: number | null; last_delivery: string | null; units_lent: number;
  neighborhood: string | null; street: string | null; ext_number: string | null;
  driver_id: string | null; driver_name: string | null;
  status: "open" | "ok" | "ordered"; notified_at: string | null; notified_by_name: string | null;
  ok_at: string | null; ok_result: string | null; ok_by_name: string | null;
};

/** Genera las alertas que ya tocan y cierra las de clientes que ya pidieron. Se llama al abrir las pantallas. */
export async function refreshAlerts(tx: Tx, business: Business, today: string): Promise<void> {
  await tx.query(
    `WITH hist AS (
       SELECT customer_id, max(delivery_date) AS last_date,
              CASE WHEN count(*) >= 2 THEN round((max(delivery_date) - min(delivery_date))::numeric / (count(*) - 1))::int END AS avg_gap,
              (array_agg(units ORDER BY delivery_date DESC))[1] AS last_units
       FROM orders WHERE delivery_status IN ('delivered','partial') GROUP BY customer_id),
     c AS (
       SELECT cu.id,
              coalesce(cu.reorder_days, h.avg_gap,
                -- Sin hábito ni historial: litros de su pedido usual ÷ (personas × 2 L al día).
                CASE WHEN cu.household_size IS NOT NULL THEN
                  greatest(1, floor(coalesce(cu.usual_units, h.last_units, 1) * (SELECT coalesce(max(liters), 20) FROM products WHERE active AND returnable) / (cu.household_size * 2)))::int END) AS cycle,
              CASE WHEN cu.reorder_days IS NOT NULL THEN 'declared' WHEN h.avg_gap IS NOT NULL THEN 'history' ELSE 'household' END AS src,
              greatest(h.last_date, CASE WHEN cu.reorder_days IS NOT NULL THEN (cu.habit_set_at AT TIME ZONE $3)::date END) AS base
       FROM customers cu LEFT JOIN hist h ON h.customer_id = cu.id)
     INSERT INTO reorder_alerts (business_id, customer_id, due_date, cycle_days, cycle_source)
     SELECT $1, c.id, c.base + c.cycle, c.cycle, c.src FROM c
     WHERE c.cycle BETWEEN 1 AND 90 AND c.base IS NOT NULL AND c.base + c.cycle <= $2::date + 1
       AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.delivery_status IN ${OPEN_ORDER})
       AND NOT EXISTS (SELECT 1 FROM reorder_alerts r WHERE r.customer_id = c.id AND r.status = 'open')
     ON CONFLICT (customer_id, due_date) DO NOTHING`,
    [business.id, today, business.timezone]);
  // El cliente ya pidió después de que salió la alerta: se cierra sola.
  await tx.query(
    `UPDATE reorder_alerts r SET status = 'ordered', ok_result = coalesce(ok_result, 'ordered'), ok_at = coalesce(ok_at, now())
     WHERE r.status = 'open' AND EXISTS (
       SELECT 1 FROM orders o WHERE o.customer_id = r.customer_id AND o.delivery_status <> 'cancelled' AND o.created_at > r.created_at)`);
}

const SELECT = `
  SELECT r.id, r.customer_id, cu.name AS customer_name, cu.phone AS customer_phone,
         to_char(r.due_date, 'YYYY-MM-DD') AS due_date, r.cycle_days, r.cycle_source, cu.usual_units, cu.units_lent,
         (SELECT to_char(max(o.delivery_date), 'YYYY-MM-DD') FROM orders o
            WHERE o.customer_id = cu.id AND o.delivery_status IN ('delivered','partial')) AS last_delivery,
         n.name AS neighborhood, a.street, a.ext_number, n.driver_id, d.name AS driver_name,
         r.status, r.notified_at, nb.name AS notified_by_name, r.ok_at, r.ok_result, ob.name AS ok_by_name
  FROM reorder_alerts r
  JOIN customers cu ON cu.id = r.customer_id
  LEFT JOIN LATERAL (SELECT * FROM addresses a WHERE a.customer_id = cu.id ORDER BY a.created_at DESC LIMIT 1) a ON true
  LEFT JOIN neighborhoods n ON n.id = a.neighborhood_id
  LEFT JOIN app_users d ON d.id = n.driver_id
  LEFT JOIN app_users nb ON nb.id = r.notified_by
  LEFT JOIN app_users ob ON ob.id = r.ok_by`;

/**
 * Alertas en rojo (abiertas) y las resueltas hoy.
 * Con driverId: solo las de sus colonias y las de colonias sin repartidor asignado.
 */
export async function listAlerts(tx: Tx, opts: { driverId?: string | null; today: string; timezone: string }): Promise<{ open: AlertView[]; done: AlertView[] }> {
  const params: unknown[] = [opts.today, opts.timezone];
  let scope = "";
  if (opts.driverId) { params.push(opts.driverId); scope = "AND (n.driver_id = $3 OR n.driver_id IS NULL)"; }
  const { rows } = await tx.query(
    `${SELECT}
     WHERE (r.status = 'open' OR (r.ok_at AT TIME ZONE $2)::date = $1::date) ${scope}
     ORDER BY r.status = 'open' DESC, r.due_date, cu.name`, params);
  return { open: rows.filter((r: AlertView) => r.status === "open"), done: rows.filter((r: AlertView) => r.status !== "open") };
}

export async function countOpenAlerts(tx: Tx, driverId?: string | null): Promise<number> {
  const params: unknown[] = [];
  let scope = "";
  if (driverId) { params.push(driverId); scope = "AND (n.driver_id = $1 OR n.driver_id IS NULL)"; }
  const { rows } = await tx.query(
    `SELECT count(*)::int AS n FROM reorder_alerts r
     LEFT JOIN LATERAL (SELECT neighborhood_id FROM addresses a WHERE a.customer_id = r.customer_id ORDER BY a.created_at DESC LIMIT 1) a ON true
     LEFT JOIN neighborhoods n ON n.id = a.neighborhood_id
     WHERE r.status = 'open' ${scope}`, params);
  return rows[0].n;
}

async function lockAlert(tx: Tx, id: string) {
  const { rows } = await tx.query(
    `SELECT r.id, r.status, cu.id AS customer_id, cu.name, cu.phone, cu.usual_units
     FROM reorder_alerts r JOIN customers cu ON cu.id = r.customer_id WHERE r.id = $1 FOR UPDATE OF r`, [id]);
  if (!rows[0]) throw new DomainError("not_found", "Alerta no encontrada.");
  return rows[0] as { id: string; status: string; customer_id: string; name: string; phone: string; usual_units: number | null };
}

/** Se mandó el WhatsApp: queda anotado quién y cuándo, pero la alerta sigue en rojo hasta el OK. */
export async function markAlertNotified(tx: Tx, id: string, userId: string) {
  const a = await lockAlert(tx, id);
  await tx.query("UPDATE reorder_alerts SET notified_at = now(), notified_by = $2 WHERE id = $1", [id, userId]);
  return a;
}

export const OK_RESULTS: Record<string, string> = {
  will_order: "Va a pedir", not_now: "Ahorita no", no_answer: "No contestó", ordered: "Ya pidió",
};

/** OK del repartidor o del dueño: la alerta deja de estar en rojo. */
export async function ackAlert(tx: Tx, id: string, userId: string, result: string): Promise<void> {
  if (!OK_RESULTS[result] || result === "ordered") throw new DomainError("invalid_input", "Elige qué pasó con el cliente.");
  const a = await lockAlert(tx, id);
  if (a.status !== "open") return;
  await tx.query(
    "UPDATE reorder_alerts SET status = 'ok', ok_at = now(), ok_by = $2, ok_result = $3 WHERE id = $1", [id, userId, result]);
}

export function reorderText(business: Business, customerName: string, senderName: string, usualUnits: number | null, link: string): string {
  const first = customerName.trim().split(/\s+/)[0] || "";
  const qty = usualUnits ? ` (${usualUnits} ${usualUnits === 1 ? "garrafón" : "garrafones"})` : "";
  return `Hola${first ? " " + first : ""}, soy ${senderName.split(" ")[0]} de ${business.name}. ` +
    `Ya te toca tu agua${qty}. ¿Te la llevamos? Pide con un toque aquí: ${link}`;
}
