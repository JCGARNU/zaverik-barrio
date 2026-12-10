import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, localNow } from "@/lib/format";
import { pool, withBusiness } from "@/lib/db";
import { firstAvailableSlot, listSlots } from "@/core/availability";
import { calendarForDate } from "@/core/calendar";
import { quote } from "@/core/quote";
import { cancelOrder, confirmOrder, getOrderByFolio, verifyOrderAccessToken, type ConfirmOrderInput } from "@/core/orders";
import { customerFromToken, customerProfile } from "@/core/customers";
import { DomainError } from "@/core/errors";
import type { Business } from "@/core/business";
import { admin, key, loadBusiness, resetDb } from "./helpers";

let ids: Awaited<ReturnType<typeof resetDb>>;
let agua: Business;
let manantial: Business;

beforeAll(async () => {
  ids = await resetDb();
  agua = await loadBusiness("agua-clara");
  manantial = await loadBusiness("manantial");
});
afterAll(async () => { await pool().end(); });

/** Próxima fecha futura (desde mañana) con ventana en Centro (lunes a sábado). */
function nextServiceDate(from: string) {
  let d = addDays(from, 1);
  while (new Date(d + "T12:00:00Z").getUTCDay() === 0) d = addDays(d, 1);
  return d;
}

async function centroSlot(date: string, start = "10:00:00") {
  return withBusiness(agua.id, async (tx) => {
    const slots = await listSlots(tx, agua, { neighborhoodId: ids.centro, units: 2, fromDate: date, days: 1 });
    return slots.find((s) => s.start_time === start)!;
  });
}

function mariaInput(slotId: string, k = key()): ConfirmOrderInput {
  return {
    idempotencyKey: k,
    customer: { name: "María López", phone: "55 1234 5678" },
    address: { street: "Calle Juárez", extNumber: "45", neighborhoodId: ids.centro, refs: "Casa amarilla" },
    items: [{ productId: ids.g20, qty: 2 }],
    emptiesReturned: 2,
    slotId,
    paymentMethod: "cash",
    channel: "web",
    source: "qr",
    privacyAccepted: true,
    actor: { type: "customer" },
  };
}

describe("cotización", () => {
  it("separa agua, envío, depósito y total", async () => {
    const q = await withBusiness(agua.id, (tx) => quote(tx, agua, {
      neighborhoodId: ids.centro, items: [{ productId: ids.g20, qty: 2 }], emptiesReturned: 1 }));
    expect(q.subtotalCents).toBe(5000);
    expect(q.deliveryFeeCents).toBe(0);
    expect(q.lentUnits).toBe(1);
    expect(q.depositCents).toBe(8000);
    expect(q.totalCents).toBe(13000);
  });

  it("sin depósito cuando el cliente entrega todos sus envases", async () => {
    const q = await withBusiness(agua.id, (tx) => quote(tx, agua, {
      neighborhoodId: ids.centro, items: [{ productId: ids.g20, qty: 2 }], emptiesReturned: 2 }));
    expect(q.totalCents).toBe(5000);
    expect(q.depositCents).toBe(0);
  });

  it("rechaza colonias de otro comercio (sin cobertura)", async () => {
    const otherHood = await admin(async (c) => (await c.query("SELECT id FROM neighborhoods WHERE business_id=$1", [manantial.id])).rows[0].id);
    await expect(withBusiness(agua.id, (tx) => quote(tx, agua, {
      neighborhoodId: otherHood, items: [{ productId: ids.g20, qty: 1 }], emptiesReturned: 0 }))).rejects.toMatchObject({ code: "no_coverage" });
  });
});

describe("hito 1: pedido desde el celular visible en el calendario del dueño", () => {
  it("María pide 2 garrafones para mañana, recibe folio y el dueño ve el mismo folio, precio y horario", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date);
    expect(slot.bookable).toBe(true);

    const res = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua, mariaInput(slot.id)));
    expect(res.order.folio).toMatch(/^AC-\d{4}$/);
    expect(res.order.total_cents).toBe(5000);
    expect(res.customerToken).toBeTruthy();
    expect(verifyOrderAccessToken(res.order.id, res.orderToken)).toBe(true);

    const cal = await withBusiness(agua.id, (tx) => calendarForDate(tx, agua, date));
    const centro = cal.neighborhoods.find((n) => n.name === "Cuernavaca Centro")!;
    const win = centro.windows.find((w) => w.slot_id === slot.id)!;
    const seen = win.orders.find((o) => o.folio === res.order.folio)!;
    expect(seen).toBeTruthy();
    expect(seen.total_cents).toBe(5000);
    expect(seen.delivery_date).toBe(date);
    expect(seen.window_start).toBe("10:00:00");
    expect(seen.window_end).toBe("12:00:00");
    expect(seen.customer_name).toBe("María López");
    expect(win.reserved_orders).toBe(slot.reserved_orders + 1);
    expect(win.reserved_units).toBe(slot.reserved_units + 2);
  });

  it("doble toque en Confirmar: un solo pedido, un folio, una reserva de cupo", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date, "16:00:00");
    const k = key();
    const input = { ...mariaInput(slot.id, k), customer: { name: "Pedro Doble", phone: "5560000001" } };
    const [a, b] = await Promise.all([
      withBusiness(agua.id, (tx) => confirmOrder(tx, agua, input)),
      withBusiness(agua.id, (tx) => confirmOrder(tx, agua, input)),
    ]);
    expect(a.order.folio).toBe(b.order.folio);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    const after = await centroSlot(date, "16:00:00");
    expect(after.reserved_orders).toBe(slot.reserved_orders + 1);
    const n = await admin(async (c) => (await c.query("SELECT count(*)::int n FROM orders WHERE idempotency_key=$1", [k])).rows[0].n);
    expect(n).toBe(1);
  });

  it("dos clientes por el último espacio: uno lo obtiene y el otro recibe alternativas", async () => {
    // Ventana dedicada con cupo de 1 pedido.
    const date = addDays(nextServiceDate(localNow(agua.timezone).date), 2);
    const slotId = await admin(async (c) => (await c.query(
      `INSERT INTO slots (business_id, neighborhood_id, date, start_time, end_time, max_orders)
       VALUES ($1,$2,$3,'13:00','14:00',1) RETURNING id`, [agua.id, ids.centro, date])).rows[0].id);
    const inputs = [
      { ...mariaInput(slotId), customer: { name: "Cliente Uno", phone: "5560000011" } },
      { ...mariaInput(slotId), customer: { name: "Cliente Dos", phone: "5560000012" } },
    ];
    const results = await Promise.allSettled(inputs.map((i) => withBusiness(agua.id, (tx) => confirmOrder(tx, agua, i))));
    const ok = results.filter((r) => r.status === "fulfilled");
    const ko = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(1);
    const err = ko[0].reason as DomainError;
    expect(err.code).toBe("slot_full");
    expect((err.data.alternatives as any[]).length).toBeGreaterThan(0);
    const reserved = await admin(async (c) => (await c.query("SELECT reserved_orders FROM slots WHERE id=$1", [slotId])).rows[0].reserved_orders);
    expect(reserved).toBe(1);
  });

  it("una ventana llena no se ofrece y no se puede reservar", async () => {
    const slot = await withBusiness(agua.id, async (tx) => {
      const slots = await listSlots(tx, agua, { neighborhoodId: ids.flores, units: 1, fromDate: ids.fullDate, days: 1 });
      return slots.find((s) => s.start_time === "09:00:00")!;
    });
    expect(slot.bookable).toBe(false);
    expect(slot.reason).toBe("full");
    const input = { ...mariaInput(slot.id), address: { street: "X", extNumber: "1", neighborhoodId: ids.flores }, customer: { name: "Tarde", phone: "5560000021" } };
    await expect(withBusiness(agua.id, (tx) => confirmOrder(tx, agua, input))).rejects.toMatchObject({ code: "slot_full" });
  });

  it("Pedir agua ofrece la primera ventana con cupo de la colonia", async () => {
    const s = await withBusiness(agua.id, (tx) => firstAvailableSlot(tx, agua, ids.flores, 2));
    expect(s).toBeTruthy();
    expect(s!.bookable).toBe(true);
    expect(!(s!.date === ids.fullDate && s!.start_time === "09:00:00")).toBe(true);
  });

  it("si el precio cambió, pide revisar el nuevo total antes de confirmar", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date);
    const input = { ...mariaInput(slot.id), customer: { name: "Precio", phone: "5560000031" }, expectedTotalCents: 4000 };
    await expect(withBusiness(agua.id, (tx) => confirmOrder(tx, agua, input))).rejects.toMatchObject({ code: "price_changed" });
  });
});

describe("privacidad y aislamiento", () => {
  it("el segundo comercio no puede consultar el pedido, ni por folio ni con consulta directa", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date);
    const res = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua,
      { ...mariaInput(slot.id), customer: { name: "Aislada", phone: "5560000041" } }));
    const viaService = await withBusiness(manantial.id, (tx) => getOrderByFolio(tx, res.order.folio));
    expect(viaService).toBeNull();
    const raw = await withBusiness(manantial.id, async (tx) => (await tx.query("SELECT * FROM orders WHERE id = $1", [res.order.id])).rows);
    expect(raw).toHaveLength(0);
    const customers = await withBusiness(manantial.id, async (tx) => (await tx.query("SELECT phone FROM customers")).rows);
    expect(customers.map((c) => c.phone)).not.toContain("5560000041");
    // Sin comercio fijado no hay filas operativas visibles.
    const none = await withBusiness(null, async (tx) => (await tx.query("SELECT count(*)::int n FROM orders")).rows[0].n);
    expect(none).toBe(0);
  });

  it("el rol de la app no puede escribir en otro comercio", async () => {
    await expect(withBusiness(manantial.id, (tx) => tx.query(
      "INSERT INTO neighborhoods (business_id, name) VALUES ($1, 'Intrusa')", [agua.id]))).rejects.toThrow(/row-level security/);
  });

  it("escribir el teléfono de otra persona no da acceso a sus domicilios ni a su historial", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date, "16:00:00");
    // Rosa ya existe con historial; alguien escribe su teléfono sin acceso privado.
    const res = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua, {
      ...mariaInput(slot.id), customer: { name: "Impostor", phone: "5551110001" },
      address: { street: "Otra calle", extNumber: "1", neighborhoodId: ids.centro },
    }));
    expect(res.customerToken).toBeNull(); // solo obtiene acceso a ESTE pedido
    expect(verifyOrderAccessToken(res.order.id, res.orderToken)).toBe(true);
    expect(res.order.street).toBe("Otra calle");
    // Y no puede usar addressId de Rosa sin acceso privado.
    const rosaAddr = await admin(async (c) => (await c.query("SELECT id FROM addresses WHERE customer_id=$1", [ids.rosa])).rows[0].id);
    const res2 = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua, {
      ...mariaInput(slot.id), customer: { name: "Impostor", phone: "5551110001" }, addressId: rosaAddr,
      address: { street: "Otra calle", extNumber: "2", neighborhoodId: ids.centro },
    }));
    expect(res2.order.address_id).not.toBe(rosaAddr);
  });

  it("con su acceso privado, el cliente recupera sus datos habituales para repetir", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date);
    const first = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua,
      { ...mariaInput(slot.id), customer: { name: "Repite", phone: "5560000051" } }));
    const profile = await withBusiness(agua.id, async (tx) => {
      const cid = await customerFromToken(tx, first.customerToken);
      return customerProfile(tx, cid!);
    });
    expect(profile!.addresses).toHaveLength(1);
    expect(profile!.lastOrder!.items[0]).toMatchObject({ productId: ids.g20, qty: 2 });
    const again = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua, {
      idempotencyKey: key(), customerToken: first.customerToken, addressId: profile!.addresses[0].id,
      items: profile!.lastOrder!.items, emptiesReturned: 2, slotId: slot.id, paymentMethod: "cash", channel: "web",
      actor: { type: "customer" },
    }));
    expect(again.order.customer_id).toBe(first.order.customer_id);
    expect(again.order.address_id).toBe(first.order.address_id);
    // El token de un comercio no sirve en otro.
    const cross = await withBusiness(manantial.id, (tx) => customerFromToken(tx, first.customerToken));
    expect(cross).toBeNull();
  });
});

describe("cancelación", () => {
  it("libera el cupo una sola vez aunque se repita, y registra quién y por qué", async () => {
    const date = nextServiceDate(localNow(agua.timezone).date);
    const slot = await centroSlot(date);
    const res = await withBusiness(agua.id, (tx) => confirmOrder(tx, agua,
      { ...mariaInput(slot.id), customer: { name: "Cancela", phone: "5560000061" } }));
    const before = await centroSlot(date);
    const c1 = await withBusiness(agua.id, (tx) => cancelOrder(tx, agua, { orderId: res.order.id, actor: { type: "customer" }, reason: "Ya tengo agua" }));
    await withBusiness(agua.id, (tx) => cancelOrder(tx, agua, { orderId: res.order.id, actor: { type: "customer" } }));
    const after = await centroSlot(date);
    expect(c1.delivery_status).toBe("cancelled");
    expect(c1.cancel_reason).toBe("Ya tengo agua");
    expect(after.reserved_orders).toBe(before.reserved_orders - 1);
    expect(after.reserved_units).toBe(before.reserved_units - 2);
    const events = await admin(async (c) => (await c.query(
      "SELECT action FROM audit_events WHERE entity_id=$1 ORDER BY id", [res.order.id])).rows.map((r) => r.action));
    expect(events).toEqual(["confirmed", "cancelled"]);
  });
});
