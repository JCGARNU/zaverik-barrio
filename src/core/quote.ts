import type { Tx } from "@/lib/db";
import type { Business } from "./business";
import { DomainError } from "./errors";

export type QuoteInput = {
  neighborhoodId: string;
  items: { productId: string; qty: number }[];
  /** Envases vacíos que el cliente entregará al repartidor. */
  emptiesReturned: number;
};

export type QuoteLine = {
  productId: string; name: string; liters: number; qty: number;
  unitPriceCents: number; depositCents: number; lineCents: number; lent: number;
};

export type Quote = {
  lines: QuoteLine[];
  units: number;
  returnableUnits: number;
  emptiesReturned: number;
  /** Envases del negocio que quedan en poder del cliente con este pedido. */
  lentUnits: number;
  subtotalCents: number;
  deliveryFeeCents: number;
  depositCents: number;
  totalCents: number;
};

/** Cotiza siempre con precios de la base de datos; nunca confía en montos del celular. */
export async function quote(tx: Tx, business: Business, input: QuoteInput): Promise<Quote> {
  const items = (input.items ?? []).filter((i) => i && Number.isInteger(i.qty) && i.qty > 0);
  if (items.length === 0) throw new DomainError("invalid_input", "Elige al menos un producto.");
  if (items.some((i) => i.qty > 50)) throw new DomainError("invalid_input", "Para más de 50 piezas, llama al negocio.");
  const empties = Math.max(0, Math.floor(Number(input.emptiesReturned) || 0));

  const { rows: nb } = await tx.query(
    "SELECT id, delivery_fee_cents FROM neighborhoods WHERE id = $1 AND active", [input.neighborhoodId]);
  if (!nb[0]) throw new DomainError("no_coverage", "Por ahora no entregamos en esa colonia.");

  const ids = items.map((i) => i.productId);
  const { rows: prods } = await tx.query(
    "SELECT id, name, liters, price_cents, returnable, deposit_cents FROM products WHERE id = ANY($1::uuid[]) AND active",
    [ids]);
  const byId = new Map(prods.map((p: any) => [p.id, p]));

  let emptiesLeft = empties;
  const lines: QuoteLine[] = items.map((i) => {
    const p: any = byId.get(i.productId);
    if (!p) throw new DomainError("invalid_input", "Un producto ya no está disponible.");
    let lent = 0;
    if (p.returnable) {
      const covered = Math.min(emptiesLeft, i.qty);
      emptiesLeft -= covered;
      lent = i.qty - covered;
    }
    const deposit = business.settings.depositPolicy === "per_unit_lent" ? lent * p.deposit_cents : 0;
    return {
      productId: p.id, name: p.name, liters: p.liters, qty: i.qty,
      unitPriceCents: p.price_cents, depositCents: deposit, lineCents: p.price_cents * i.qty, lent,
    };
  });

  const units = lines.reduce((a, l) => a + l.qty, 0);
  const returnableUnits = lines.reduce((a, l) => a + (byId.get(l.productId) as any).returnable * l.qty, 0);
  if (empties > returnableUnits) {
    throw new DomainError("invalid_input", `Puedes entregar hasta ${returnableUnits} envases en este pedido.`);
  }
  const subtotalCents = lines.reduce((a, l) => a + l.lineCents, 0);
  const depositCents = lines.reduce((a, l) => a + l.depositCents, 0);
  const deliveryFeeCents = nb[0].delivery_fee_cents;
  return {
    lines, units, returnableUnits, emptiesReturned: empties,
    lentUnits: lines.reduce((a, l) => a + l.lent, 0),
    subtotalCents, deliveryFeeCents, depositCents,
    totalCents: subtotalCents + deliveryFeeCents + depositCents,
  };
}
