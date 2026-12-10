import type { Tx } from "@/lib/db";
import type { Business } from "./business";
import { issueCustomerToken, normalizePhone } from "./customers";
import { DomainError } from "./errors";

export type RegisterInput = {
  name: string;
  phone: string;
  neighborhoodId: string;
  street: string;
  extNumber: string;
  refs?: string;
  unitsLent?: number;
  reorderDays?: number | null;
  usualUnits?: number | null;
  via: "driver" | "owner" | "import";
  userId: string;
};

export type RegisterResult = {
  customerId: string;
  name: string;
  phone: string;
  /** true si el teléfono ya existía: no se duplica ni se sobrescribe. */
  existing: boolean;
};

/**
 * Alta de un cliente que ya compra (en la puerta, desde el panel o por importación).
 * El teléfono es la llave: si ya existe, se devuelve ese cliente sin tocar sus datos.
 */
export async function registerCustomer(tx: Tx, business: Business, input: RegisterInput): Promise<RegisterResult> {
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const phone = normalizePhone(input.phone);
  const street = String(input.street ?? "").trim().slice(0, 120);
  const ext = String(input.extNumber ?? "").trim().slice(0, 20);
  const refs = String(input.refs ?? "").trim().slice(0, 200) || null;
  const lent = Math.max(0, Math.min(50, Math.floor(Number(input.unitsLent) || 0)));
  const reorder = input.reorderDays ? Math.max(1, Math.min(90, Math.floor(Number(input.reorderDays)))) : null;
  const usual = input.usualUnits ? Math.max(1, Math.min(50, Math.floor(Number(input.usualUnits)))) : null;

  if (name.length < 2) throw new DomainError("invalid_input", "Escribe el nombre del cliente.");
  if (!/^[0-9]{10}$/.test(phone)) throw new DomainError("invalid_input", "El teléfono debe tener 10 dígitos.");

  const { rows: found } = await tx.query("SELECT id, name, phone FROM customers WHERE phone = $1", [phone]);
  if (found[0]) return { customerId: found[0].id, name: found[0].name, phone, existing: true };

  if (!street || !ext) throw new DomainError("invalid_input", "Escribe calle y número.");
  const { rows: nb } = await tx.query("SELECT id FROM neighborhoods WHERE id = $1 AND active", [input.neighborhoodId]);
  if (!nb[0]) throw new DomainError("no_coverage", "Elige una colonia donde entregas.");

  const { rows } = await tx.query(
    `INSERT INTO customers (business_id, name, phone, created_via, registered_by, units_lent, reorder_days, usual_units,
       habit_set_by, habit_set_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9::text IS NULL THEN NULL ELSE now() END) RETURNING id`,
    [business.id, name, phone, input.via, input.userId, lent, reorder, usual,
     reorder || usual ? (input.via === "driver" ? "driver" : "owner") : null]);
  const customerId = rows[0].id as string;
  await tx.query(
    `INSERT INTO addresses (business_id, customer_id, label, street, ext_number, neighborhood_id, refs)
     VALUES ($1, $2, 'Casa', $3, $4, $5, $6)`,
    [business.id, customerId, street, ext, nb[0].id, refs]);
  await tx.query(
    `INSERT INTO audit_events (business_id, entity, entity_id, action, actor_type, actor_id, data)
     VALUES ($1, 'customer', $2, 'registered', 'user', $3, $4)`,
    [business.id, customerId, input.userId, JSON.stringify({ via: input.via, units_lent: lent })]);
  return { customerId, name, phone, existing: false };
}

export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Liga personal: al abrirla, el celular queda con acceso al cliente sin contraseña. */
export async function personalLink(tx: Tx, business: Business, customerId: string, kind: "link" | "label" = "link"): Promise<string> {
  const token = await issueCustomerToken(tx, business.id, customerId, kind);
  return `${baseUrl()}/c/${business.slug}/acceso?t=${token}${kind === "label" ? "&src=etiqueta" : ""}`;
}

export function firstName(name: string): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** Enlace de WhatsApp con texto listo; lo envía el dueño o repartidor desde su propio teléfono. */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/52${normalizePhone(phone)}?text=${encodeURIComponent(text)}`;
}

export function welcomeText(business: Business, customerName: string, senderName: string, link: string): string {
  const who = firstName(senderName);
  return `Hola ${firstName(customerName)}, ${who ? `soy ${who} de ` : "le escribimos de "}${business.name}. ` +
    `Ya quedó registrado(a). Para pedir su garrafón solo toque aquí y se lo llevamos a su casa:\n${link}`;
}

export function onTheWayText(business: Business, customerName: string, senderName: string, folio: string): string {
  return `Hola ${firstName(customerName)}, soy ${firstName(senderName)} de ${business.name}. ` +
    `Voy en camino con su pedido ${folio}. Llego en unos minutos.`;
}

export type ImportRow = { line: number; name: string; phone: string; colonia: string; street: string; ext: string; lent: number };

/** Lee líneas "Nombre, Teléfono, Colonia, Calle, Número, Garrafones prestados" (coma o tabulador). */
export function parseImport(text: string): ImportRow[] {
  return String(text ?? "").split(/\r?\n/).map((raw, i) => ({ raw: raw.trim(), line: i + 1 }))
    .filter((r) => r.raw && !/^nombre\b/i.test(r.raw))
    .map(({ raw, line }) => {
      const p = raw.split(raw.includes("\t") ? "\t" : ",").map((x) => x.trim());
      return { line, name: p[0] ?? "", phone: p[1] ?? "", colonia: p[2] ?? "", street: p[3] ?? "", ext: p[4] ?? "", lent: Number(p[5]) || 0 };
    });
}

/** Hábito declarado por el cliente, el repartidor o el dueño: cada cuántos días pide y cuántos garrafones. */
export async function setHabit(tx: Tx, customerId: string, input: {
  reorderDays: number | null; usualUnits: number | null; by: "customer" | "driver" | "owner";
}): Promise<void> {
  const days = input.reorderDays ? Math.max(1, Math.min(90, Math.floor(Number(input.reorderDays)))) : null;
  const units = input.usualUnits ? Math.max(1, Math.min(50, Math.floor(Number(input.usualUnits)))) : null;
  await tx.query(
    `UPDATE customers SET reorder_days = $2, usual_units = $3, habit_set_by = $4, habit_set_at = now() WHERE id = $1`,
    [customerId, days, units, input.by]);
}
