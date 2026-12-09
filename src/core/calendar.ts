import type { Tx } from "@/lib/db";
import { ensureSlots } from "./availability";
import type { Business } from "./business";
import { listOrdersForDate, type OrderView } from "./orders";

export type CalendarWindow = {
  slot_id: string; start_time: string; end_time: string;
  max_orders: number | null; max_units: number | null; reserved_orders: number; reserved_units: number; closed: boolean;
  orders: OrderView[];
};
export type CalendarDay = {
  date: string;
  neighborhoods: { id: string; name: string; windows: CalendarWindow[] }[];
  totals: { orders: number; units: number; totalCents: number };
};

/** Calendario del dueño: colonias × ventanas con cupo usado y los pedidos de cada ventana. */
export async function calendarForDate(tx: Tx, business: Business, date: string): Promise<CalendarDay> {
  await ensureSlots(tx, business, date, 1);
  const { rows: slots } = await tx.query(
    `SELECT s.id AS slot_id, s.neighborhood_id, n.name AS neighborhood, s.start_time, s.end_time, s.max_orders, s.max_units,
            s.reserved_orders, s.reserved_units, s.closed
     FROM slots s JOIN neighborhoods n ON n.id = s.neighborhood_id
     WHERE s.date = $1 ORDER BY n.sort, n.name, s.start_time`, [date]);
  const orders = await listOrdersForDate(tx, date);
  const map = new Map<string, { id: string; name: string; windows: CalendarWindow[] }>();
  for (const s of slots) {
    if (!map.has(s.neighborhood_id)) map.set(s.neighborhood_id, { id: s.neighborhood_id, name: s.neighborhood, windows: [] });
    map.get(s.neighborhood_id)!.windows.push({
      slot_id: s.slot_id, start_time: s.start_time, end_time: s.end_time, max_orders: s.max_orders, max_units: s.max_units,
      reserved_orders: s.reserved_orders, reserved_units: s.reserved_units, closed: s.closed,
      orders: orders.filter((o) => o.slot_id === s.slot_id),
    });
  }
  const active = orders.filter((o) => o.delivery_status !== "cancelled");
  return {
    date,
    neighborhoods: [...map.values()],
    totals: {
      orders: active.length,
      units: active.reduce((a, o) => a + o.units, 0),
      totalCents: active.reduce((a, o) => a + o.total_cents, 0),
    },
  };
}

export type DashboardSummary = {
  today: number; unassigned: number; onTheWay: number; incidents: number; pendingPayments: number; pendingPaymentsCents: number;
};

/** Resumen de la pantalla inicial del panel. */
export async function dashboardSummary(tx: Tx, date: string): Promise<DashboardSummary> {
  const { rows } = await tx.query(
    `SELECT
       count(*) FILTER (WHERE delivery_date = $1 AND delivery_status <> 'cancelled')::int AS today,
       count(*) FILTER (WHERE delivery_date >= $1 AND delivery_status = 'scheduled')::int AS unassigned,
       count(*) FILTER (WHERE delivery_status = 'out_for_delivery')::int AS on_the_way,
       count(*) FILTER (WHERE delivery_status IN ('failed','partial') AND delivery_date >= $1::date - 7)::int AS incidents,
       count(*) FILTER (WHERE delivery_status IN ('delivered','partial') AND payment_status IN ('pending','transfer_pending'))::int AS pending_payments,
       coalesce(sum(total_cents) FILTER (WHERE delivery_status IN ('delivered','partial') AND payment_status IN ('pending','transfer_pending')),0)::int AS pending_cents
     FROM orders`, [date]);
  const r = rows[0];
  return { today: r.today, unassigned: r.unassigned, onTheWay: r.on_the_way, incidents: r.incidents,
    pendingPayments: r.pending_payments, pendingPaymentsCents: r.pending_cents };
}
