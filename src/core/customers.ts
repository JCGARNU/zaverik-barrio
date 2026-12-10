import { createHash, randomBytes } from "node:crypto";
import type { Tx } from "@/lib/db";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Emite un token de acceso privado. Solo se guarda el hash; el token viaja en el enlace/cookie. */
export async function issueCustomerToken(
  tx: Tx, businessId: string, customerId: string, kind: "web" | "link" | "label" = "web",
): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await tx.query(
    "INSERT INTO customer_tokens (business_id, customer_id, token_hash, kind) VALUES ($1, $2, $3, $4)",
    [businessId, customerId, hashToken(token), kind]);
  return token;
}

/** Resuelve el token al cliente dentro del comercio activo (RLS). */
export async function customerFromToken(tx: Tx, token: string | undefined | null): Promise<string | null> {
  if (!token || token.length < 20) return null;
  const { rows } = await tx.query(
    "UPDATE customer_tokens SET last_used_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING customer_id",
    [hashToken(token)]);
  return rows[0]?.customer_id ?? null;
}

export function normalizePhone(raw: string): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  // Acepta +52, 52 o 044/045 delante; se guardan 10 dígitos.
  if (digits.length === 12 && digits.startsWith("52")) return digits.slice(2);
  if (digits.length === 13 && digits.startsWith("521")) return digits.slice(3);
  return digits;
}

export type CustomerProfile = {
  id: string; name: string; phone: string;
  units_lent: number; usual_units: number | null; reorder_days: number | null;
  addresses: { id: string; label: string; street: string; ext_number: string; neighborhood_id: string; neighborhood: string; refs: string | null }[];
  lastOrder: { items: { productId: string; qty: number }[]; empties: number; paymentMethod: string; addressId: string } | null;
};

/** Datos habituales del cliente con acceso privado (para repetir sin volver a capturar). */
export async function customerProfile(tx: Tx, customerId: string): Promise<CustomerProfile | null> {
  const { rows: c } = await tx.query("SELECT id, name, phone, units_lent, usual_units, reorder_days FROM customers WHERE id = $1", [customerId]);
  if (!c[0]) return null;
  const { rows: addresses } = await tx.query(
    `SELECT a.id, a.label, a.street, a.ext_number, a.neighborhood_id, n.name AS neighborhood, a.refs
     FROM addresses a JOIN neighborhoods n ON n.id = a.neighborhood_id
     WHERE a.customer_id = $1 ORDER BY a.created_at DESC`, [customerId]);
  const { rows: last } = await tx.query(
    `SELECT o.id, o.empties_expected, o.payment_method, o.address_id FROM orders o
     WHERE o.customer_id = $1 AND o.delivery_status <> 'cancelled' ORDER BY o.created_at DESC LIMIT 1`, [customerId]);
  let lastOrder: CustomerProfile["lastOrder"] = null;
  if (last[0]) {
    const { rows: items } = await tx.query(
      "SELECT product_id AS \"productId\", qty FROM order_items WHERE order_id = $1", [last[0].id]);
    lastOrder = { items, empties: last[0].empties_expected, paymentMethod: last[0].payment_method, addressId: last[0].address_id };
  }
  return { ...c[0], addresses, lastOrder };
}
