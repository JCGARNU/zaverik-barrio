import { createHmac, timingSafeEqual } from "node:crypto";
import type { Tx } from "@/lib/db";
import { localNow, timeToMinutes } from "@/lib/format";
import { evaluateSlot, listSlots, lockSlot, type SlotView } from "./availability";
import type { Business } from "./business";
import { customerFromToken, issueCustomerToken, normalizePhone } from "./customers";
import { DomainError } from "./errors";
import { quote, type Quote } from "./quote";

export type Actor = { type: "customer"; id?: string | null } | { type: "user"; id: string };

export type ConfirmOrderInput = {
  /** Generada en el celular una vez por intento de compra; repetir la llamada devuelve el mismo pedido. */
  idempotencyKey: string;
  customerToken?: string | null;
  customer?: { name: string; phone: string };
  addressId?: string;
  address?: { street: string; extNumber: string; neighborhoodId: string; refs?: string; label?: string };
  items: { productId: string; qty: number }[];
  emptiesReturned: number;
  slotId: string;
  paymentMethod: "cash" | "transfer";
  channel: "web" | "counter" | "phone" | "whatsapp";
  source?: string;
  privacyAccepted?: boolean;
  /** Total que vio el cliente; si cambió, se le muestra el nuevo antes de confirmar. */
  expectedTotalCents?: number;
  notes?: string;
  actor: Actor;
};

export type OrderView = {
  id: string; folio: string; business_id: string;
  customer_id: string; customer_name: string; customer_phone: string;
  address_id: string; street: string; ext_number: string; refs: string | null; neighborhood_id: string; neighborhood: string;
  slot_id: string; delivery_date: string; window_start: string; window_end: string;
  delivery_status: string; payment_method: string; payment_status: string;
  units: number; empties_expected: number;
  subtotal_cents: number; delivery_fee_cents: number; deposit_cents: number; total_cents: number;
  channel: string; source: string | null; driver_id: string | null; driver_name: string | null;
  created_at: string; cancelled_at: string | null; cancel_reason: string | null;
  items: { product_id: string; name: string; liters: number; qty: number; unit_price_cents: number }[];
};

export type ConfirmResult = {
  order: OrderView;
  /** Token de acceso a este pedido (enlace privado del folio). */
  orderToken: string;
  /** Token de acceso a todo el historial; solo para clientes nuevos o con acceso ya verificado. */
  customerToken: string | null;
  replayed: boolean;
};

function secret(): string {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 16) throw new Error("Falta APP_SECRET (mínimo 16 caracteres)");
  return s;
}

export function orderAccessToken(orderId: string): string {
  return createHmac("sha256", secret()).update("order:" + orderId).digest("base64url").slice(0, 32);
}

export function verifyOrderAccessToken(orderId: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const a = Buffer.from(orderAccessToken(orderId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

const ORDER_SELECT = `
  SELECT o.id, o.folio, o.business_id, o.customer_id, c.name AS customer_name, c.phone AS customer_phone,
         o.address_id, a.street, a.ext_number, a.refs, a.neighborhood_id, n.name AS neighborhood,
         o.slot_id, o.delivery_date, o.window_start, o.window_end,
         o.delivery_status, o.payment_method, o.payment_status, o.units, o.empties_expected,
         o.subtotal_cents, o.delivery_fee_cents, o.deposit_cents, o.total_cents,
         o.channel, o.source, o.driver_id, u.name AS driver_name,
         o.created_at, o.cancelled_at, o.cancel_reason
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN addresses a ON a.id = o.address_id
  JOIN neighborhoods n ON n.id = a.neighborhood_id
  LEFT JOIN app_users u ON u.id = o.driver_id`;

async function attachItems(tx: Tx, orders: any[]): Promise<OrderView[]> {
  if (orders.length === 0) return [];
  const { rows } = await tx.query(
    `SELECT order_id, product_id, name, liters, qty, unit_price_cents FROM order_items
     WHERE order_id = ANY($1::uuid[]) ORDER BY name`, [orders.map((o) => o.id)]);
  return orders.map((o) => ({ ...o, items: rows.filter((r: any) => r.order_id === o.id) }));
}

export async function getOrder(tx: Tx, orderId: string): Promise<OrderView | null> {
  const { rows } = await tx.query(`${ORDER_SELECT} WHERE o.id = $1`, [orderId]);
  return (await attachItems(tx, rows))[0] ?? null;
}

export async function getOrderByFolio(tx: Tx, folio: string): Promise<OrderView | null> {
  const { rows } = await tx.query(`${ORDER_SELECT} WHERE o.folio = $1`, [folio.toUpperCase()]);
  return (await attachItems(tx, rows))[0] ?? null;
}

export async function listOrdersForDate(tx: Tx, date: string): Promise<OrderView[]> {
  const { rows } = await tx.query(
    `${ORDER_SELECT} WHERE o.delivery_date = $1 ORDER BY n.sort, n.name, o.window_start, o.created_at`, [date]);
  return attachItems(tx, rows);
}

export async function listOrdersForCustomer(tx: Tx, customerId: string, limit = 10): Promise<OrderView[]> {
  const { rows } = await tx.query(
    `${ORDER_SELECT} WHERE o.customer_id = $1 ORDER BY o.delivery_date DESC, o.window_start DESC LIMIT $2`, [customerId, limit]);
  return attachItems(tx, rows);
}

async function audit(tx: Tx, businessId: string, entity: string, entityId: string, action: string, actor: Actor, data: object) {
  await tx.query(
    `INSERT INTO audit_events (business_id, entity, entity_id, action, actor_type, actor_id, data)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [businessId, entity, entityId, action, actor.type, actor.id ?? null, JSON.stringify(data)]);
}

function alternativesFrom(slots: SlotView[], excludeId: string) {
  return slots.filter((s) => s.bookable && s.id !== excludeId).slice(0, 4);
}

/**
 * Operación central de confirmación. La usan la web del cliente, el panel (mostrador/teléfono)
 * y, en la fase 2, WhatsApp. Todo ocurre en una transacción:
 * idempotencia → validación → cotización fresca → bloqueo y reserva del cupo → folio → pedido.
 */
export async function confirmOrder(tx: Tx, business: Business, input: ConfirmOrderInput): Promise<ConfirmResult> {
  const key = String(input.idempotencyKey ?? "").trim();
  if (key.length < 8 || key.length > 100) throw new DomainError("invalid_input", "Falta la clave de confirmación.");

  // 1) Idempotencia: el mismo intento (doble toque, reintento sin señal) devuelve el mismo pedido.
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [business.id + ":" + key]);
  const { rows: existing } = await tx.query("SELECT id, customer_id FROM orders WHERE idempotency_key = $1", [key]);
  if (existing[0]) {
    const order = (await getOrder(tx, existing[0].id))!;
    const { rows: c } = await tx.query("SELECT created_by_order_key FROM customers WHERE id = $1", [existing[0].customer_id]);
    const customerToken = c[0]?.created_by_order_key === key
      ? await issueCustomerToken(tx, business.id, existing[0].customer_id) : null;
    return { order, orderToken: orderAccessToken(order.id), customerToken, replayed: true };
  }

  if (!["cash", "transfer"].includes(input.paymentMethod)) throw new DomainError("invalid_input", "Elige la forma de pago.");
  if (!["web", "counter", "phone", "whatsapp"].includes(input.channel)) throw new DomainError("invalid_input", "Canal inválido.");

  // 2) Cliente: con acceso privado se usan sus datos; sin él, nunca se revelan datos existentes.
  const tokenCustomerId = input.actor.type === "customer" ? await customerFromToken(tx, input.customerToken) : null;
  let customerId: string;
  let issueToken = false;
  if (tokenCustomerId) {
    customerId = tokenCustomerId;
  } else {
    const name = String(input.customer?.name ?? "").trim();
    const phone = normalizePhone(input.customer?.phone ?? "");
    if (name.length < 2) throw new DomainError("invalid_input", "Escribe tu nombre.");
    if (!/^[0-9]{10}$/.test(phone)) throw new DomainError("invalid_input", "Escribe un teléfono de 10 dígitos.");
    if (input.actor.type === "customer" && !input.privacyAccepted) {
      throw new DomainError("invalid_input", "Acepta el aviso de privacidad para continuar.");
    }
    const ins = await tx.query(
      `INSERT INTO customers (business_id, name, phone, privacy_accepted_at, created_by_order_key)
       VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END, $5)
       ON CONFLICT (business_id, phone) DO NOTHING RETURNING id`,
      [business.id, name, phone, !!input.privacyAccepted, key]);
    if (ins.rows[0]) {
      customerId = ins.rows[0].id;
      issueToken = input.actor.type === "customer";
    } else {
      // Teléfono ya registrado: el pedido se suma a su historial, pero quien lo captura
      // solo obtiene acceso a ESTE pedido, no a domicilios ni pedidos anteriores.
      const { rows } = await tx.query("SELECT id FROM customers WHERE phone = $1", [phone]);
      customerId = rows[0].id;
    }
  }

  // 3) Domicilio y cobertura
  let addressId: string;
  let neighborhoodId: string;
  if (input.addressId && (tokenCustomerId || input.actor.type === "user")) {
    const { rows } = await tx.query(
      "SELECT a.id, a.neighborhood_id FROM addresses a WHERE a.id = $1 AND a.customer_id = $2", [input.addressId, customerId]);
    if (!rows[0]) throw new DomainError("invalid_input", "No encontramos ese domicilio.");
    addressId = rows[0].id;
    neighborhoodId = rows[0].neighborhood_id;
  } else {
    const a = input.address;
    const street = String(a?.street ?? "").trim();
    const ext = String(a?.extNumber ?? "").trim();
    if (!street || !ext) throw new DomainError("invalid_input", "Escribe calle y número.");
    const { rows: nb } = await tx.query("SELECT id FROM neighborhoods WHERE id = $1 AND active", [a!.neighborhoodId]);
    if (!nb[0]) throw new DomainError("no_coverage", "Por ahora no entregamos en esa colonia.");
    neighborhoodId = nb[0].id;
    const refs = String(a?.refs ?? "").trim() || null;
    const same = tokenCustomerId ? await tx.query(
      `SELECT id FROM addresses WHERE customer_id = $1 AND lower(street) = lower($2) AND lower(ext_number) = lower($3)
       AND neighborhood_id = $4 LIMIT 1`, [customerId, street, ext, neighborhoodId]) : { rows: [] as any[] };
    if (same.rows[0]) {
      addressId = same.rows[0].id;
    } else {
      const { rows } = await tx.query(
        `INSERT INTO addresses (business_id, customer_id, label, street, ext_number, neighborhood_id, refs)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [business.id, customerId, String(a?.label ?? "Casa").slice(0, 30) || "Casa", street, ext, neighborhoodId, refs]);
      addressId = rows[0].id;
    }
  }

  // 4) Cotización fresca con precios vigentes
  const q: Quote = await quote(tx, business, { neighborhoodId, items: input.items, emptiesReturned: input.emptiesReturned });
  if (input.expectedTotalCents != null && input.expectedTotalCents !== q.totalCents) {
    throw new DomainError("price_changed", "El precio cambió. Revisa el nuevo total antes de confirmar.", { quote: q });
  }

  // 5) Cupo: se bloquea la ventana y se revalida en el momento de confirmar
  const slot = await lockSlot(tx, input.slotId);
  if (!slot || slot.neighborhood_id !== neighborhoodId) {
    throw new DomainError("slot_unavailable", "Ese horario no corresponde a tu colonia.");
  }
  const evaluated = evaluateSlot(slot, business, q.units);
  if (!evaluated.bookable) {
    const alternatives = alternativesFrom(await listSlots(tx, business, { neighborhoodId, units: q.units }), slot.id);
    const msg = evaluated.reason === "full"
      ? "Alguien acaba de tomar el último espacio de ese horario. Elige otro:"
      : "Ese horario ya no está disponible. Elige otro:";
    throw new DomainError(evaluated.reason === "full" ? "slot_full" : "slot_unavailable", msg, { alternatives });
  }
  await tx.query(
    "UPDATE slots SET reserved_orders = reserved_orders + 1, reserved_units = reserved_units + $2 WHERE id = $1",
    [slot.id, q.units]);

  // 6) Folio consecutivo por comercio (misma transacción: sin huecos ni duplicados)
  const { rows: f } = await tx.query(
    "UPDATE businesses SET folio_seq = folio_seq + 1 WHERE id = $1 RETURNING folio_prefix, folio_seq", [business.id]);
  const folio = `${f[0].folio_prefix}-${f[0].folio_seq}`;

  // 7) Pedido con precios congelados
  const { rows: o } = await tx.query(
    `INSERT INTO orders (business_id, folio, customer_id, address_id, slot_id, delivery_date, window_start, window_end,
       payment_method, payment_status, units, empties_expected, subtotal_cents, delivery_fee_cents, deposit_cents, total_cents,
       channel, source, idempotency_key, created_by_user_id, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING id`,
    [business.id, folio, customerId, addressId, slot.id, slot.date, slot.start_time, slot.end_time,
     input.paymentMethod, input.paymentMethod === "transfer" ? "transfer_pending" : "pending",
     q.units, q.emptiesReturned, q.subtotalCents, q.deliveryFeeCents, q.depositCents, q.totalCents,
     input.channel, input.source?.slice(0, 40) ?? null, key,
     input.actor.type === "user" ? input.actor.id : null, input.notes?.slice(0, 500) ?? null]);
  const orderId = o[0].id;
  // Repartidor predeterminado: quien dio de alta al cliente; si no, el que atiende la colonia.
  // El dueño puede cambiarlo después desde "Pedidos de hoy".
  const { rows: drv } = await tx.query(
    `SELECT coalesce(
       (SELECT u.id FROM customers c JOIN app_users u ON u.id = c.registered_by WHERE c.id = $1 AND u.role = 'driver' AND u.active),
       (SELECT u.id FROM addresses a JOIN neighborhoods n ON n.id = a.neighborhood_id JOIN app_users u ON u.id = n.driver_id
          WHERE a.id = $2 AND u.active)) AS driver_id`, [customerId, addressId]);
  if (drv[0]?.driver_id) {
    await tx.query("UPDATE orders SET driver_id = $2, delivery_status = 'assigned' WHERE id = $1", [orderId, drv[0].driver_id]);
  }
  for (const l of q.lines) {
    await tx.query(
      `INSERT INTO order_items (business_id, order_id, product_id, name, liters, unit_price_cents, deposit_cents, qty)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [business.id, orderId, l.productId, l.name, l.liters, l.unitPriceCents, l.depositCents, l.qty]);
  }
  await audit(tx, business.id, "order", orderId, "confirmed", input.actor, {
    folio, slot_id: slot.id, total_cents: q.totalCents, units: q.units, channel: input.channel,
  });

  const customerToken = issueToken || tokenCustomerId ? await issueCustomerToken(tx, business.id, customerId) : null;
  return { order: (await getOrder(tx, orderId))!, orderToken: orderAccessToken(orderId), customerToken, replayed: false };
}

/** ¿Puede el cliente todavía reprogramar o cancelar? */
export function customerCanChange(order: OrderView, business: Business, now = new Date()): boolean {
  if (!["scheduled", "assigned"].includes(order.delivery_status)) return false;
  const local = localNow(business.timezone, now);
  const days = (Date.parse(order.delivery_date) - Date.parse(local.date)) / 86_400_000;
  const minutesUntilStart = days * 1440 + timeToMinutes(order.window_start) - local.minutes;
  return minutesUntilStart >= business.settings.changeCutoffHours * 60;
}

/** Cancela: libera el cupo y registra quién, cuándo y por qué. Repetirla no altera saldos. */
export async function cancelOrder(
  tx: Tx, business: Business, input: { orderId: string; actor: Actor; reason?: string },
): Promise<OrderView> {
  const { rows } = await tx.query(
    "SELECT id, slot_id, units, delivery_status FROM orders WHERE id = $1 FOR UPDATE", [input.orderId]);
  const o = rows[0];
  if (!o) throw new DomainError("not_found", "Pedido no encontrado.");
  if (o.delivery_status === "cancelled") return (await getOrder(tx, o.id))!;
  if (!["scheduled", "assigned"].includes(o.delivery_status)) {
    throw new DomainError("too_late", "El pedido ya salió a reparto. Llama al negocio para cualquier cambio.");
  }
  if (input.actor.type === "customer") {
    const view = (await getOrder(tx, o.id))!;
    if (!customerCanChange(view, business)) {
      throw new DomainError("too_late", "Ya no es posible cancelar en línea. Llama al negocio.");
    }
  }
  await tx.query("SELECT id FROM slots WHERE id = $1 FOR UPDATE", [o.slot_id]);
  await tx.query(
    "UPDATE slots SET reserved_orders = reserved_orders - 1, reserved_units = reserved_units - $2 WHERE id = $1",
    [o.slot_id, o.units]);
  const by = input.actor.type === "user" ? `user:${input.actor.id}` : `customer:${input.actor.id ?? "enlace"}`;
  await tx.query(
    `UPDATE orders SET delivery_status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3
     WHERE id = $1`, [o.id, by, input.reason?.slice(0, 200) ?? null]);
  await audit(tx, business.id, "order", o.id, "cancelled", input.actor, { reason: input.reason ?? null });
  return (await getOrder(tx, o.id))!;
}
