import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool, withBusiness } from "@/lib/db";
import { addDays, localNow } from "@/lib/format";
import { listSlots } from "@/core/availability";
import { confirmOrder } from "@/core/orders";
import { customerFromToken, customerProfile } from "@/core/customers";
import { parseImport, personalLink, registerCustomer, setHabit, welcomeText, waLink } from "@/core/registration";
import { addCoverageRequest, listCoverageDemand, listNeighborhoodsAdmin, resolveCoverage, saveNeighborhood } from "@/core/coverage";
import { closeDelivery, driverDaySummary, failDelivery, markOnTheWay, routeForDriver, takeOrder } from "@/core/delivery";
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
  // Estas pruebas cubren "tomar pedido": sin repartidor por colonia, los pedidos nuevos llegan sin asignar.
  await admin((c) => c.query("UPDATE neighborhoods SET driver_id = NULL"));
});
afterAll(async () => { await pool().end(); });

const doña = (over: Partial<Parameters<typeof registerCustomer>[2]> = {}) => ({
  name: "María López", phone: "55 4444 1111", neighborhoodId: ids.centro, street: "Av. Juárez", extNumber: "214",
  refs: "Portón verde", unitsLent: 2, reorderDays: 7, usualUnits: 2, via: "driver" as const, userId: ids.pedro, ...over,
});

describe("alta de clientes por el repartidor", () => {
  it("registra al cliente con domicilio, préstamo y hábito, y la liga personal da acceso sin contraseña", async () => {
    const r = await withBusiness(agua.id, (tx) => registerCustomer(tx, agua, doña()));
    expect(r.existing).toBe(false);
    const link = await withBusiness(agua.id, (tx) => personalLink(tx, agua, r.customerId));
    const token = new URL(link).searchParams.get("t")!;
    const id = await withBusiness(agua.id, (tx) => customerFromToken(tx, token));
    expect(id).toBe(r.customerId);
    const prof = await withBusiness(agua.id, (tx) => customerProfile(tx, r.customerId));
    expect(prof!.addresses[0].street).toBe("Av. Juárez");
    const row = await admin(async (c) => (await c.query(
      "SELECT units_lent, reorder_days, usual_units, habit_set_by, created_via FROM customers WHERE id=$1", [r.customerId])).rows[0]);
    expect(row).toMatchObject({ units_lent: 2, reorder_days: 7, usual_units: 2, habit_set_by: "driver", created_via: "driver" });
  });

  it("no duplica un teléfono existente ni cambia sus datos", async () => {
    const r = await withBusiness(agua.id, (tx) => registerCustomer(tx, agua, doña({ name: "Otro Nombre", street: "Otra" })));
    expect(r.existing).toBe(true);
    expect(r.name).toBe("María López");
  });

  it("la liga de un comercio no sirve en otro", async () => {
    const r = await withBusiness(agua.id, (tx) => registerCustomer(tx, agua, doña({ phone: "5544441112" })));
    const link = await withBusiness(agua.id, (tx) => personalLink(tx, agua, r.customerId));
    const token = new URL(link).searchParams.get("t")!;
    expect(await withBusiness(manantial.id, (tx) => customerFromToken(tx, token))).toBeNull();
  });

  it("valida colonia y teléfono", async () => {
    await expect(withBusiness(agua.id, (tx) => registerCustomer(tx, agua, doña({ phone: "123" })))).rejects.toThrow(DomainError);
    await expect(withBusiness(agua.id, (tx) => registerCustomer(tx, agua, doña({ phone: "5544441199", neighborhoodId: "00000000-0000-0000-0000-000000000000" }))))
      .rejects.toThrow(/colonia/);
  });

  it("arma el mensaje de WhatsApp con la liga", () => {
    const t = welcomeText(agua, "María López", "Pedro Ramírez", "https://x/c/agua-clara/acceso?t=abc");
    expect(t).toContain("Hola María, soy Pedro de Purificadora Agua Clara");
    expect(waLink("55 4444 1111", t)).toMatch(/^https:\/\/wa\.me\/525544441111\?text=/);
  });

  it("el cliente puede declarar su hábito", async () => {
    await withBusiness(agua.id, (tx) => setHabit(tx, ids.rosa, { reorderDays: 10, usualUnits: 3, by: "customer" }));
    const row = await admin(async (c) => (await c.query("SELECT reorder_days, usual_units, habit_set_by FROM customers WHERE id=$1", [ids.rosa])).rows[0]);
    expect(row).toEqual({ reorder_days: 10, usual_units: 3, habit_set_by: "customer" });
  });

  it("lee la lista para importar", () => {
    const rows = parseImport("Nombre, Teléfono, Colonia\nJuan Pérez, 5512345678, Cuernavaca Centro, Morelos, 12, 2\n\nAna\t5598765432\tMaravillas\tRosal\t3");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: "Juan Pérez", phone: "5512345678", colonia: "Cuernavaca Centro", ext: "12", lent: 2 });
    expect(rows[1]).toMatchObject({ name: "Ana", colonia: "Maravillas", street: "Rosal" });
  });
});

describe("colonias y lista de espera", () => {
  it("el dueño da de alta una colonia con CP y horario, y aparece en los horarios del cliente", async () => {
    const id = await withBusiness(agua.id, (tx) => saveNeighborhood(tx, agua, {
      name: "Vista Hermosa", postalCode: "62290", feeCents: 500, active: true,
      windows: [{ weekdays: [1, 2, 3, 4, 5, 6], start: "11:00", end: "13:00", maxOrders: 5 }],
    }));
    const list = await withBusiness(agua.id, (tx) => listNeighborhoodsAdmin(tx));
    const j = list.find((n) => n.id === id)!;
    expect(j).toMatchObject({ postal_code: "62290", delivery_fee_cents: 500 });
    expect(j.windows[0]).toMatchObject({ start: "11:00", end: "13:00", max_orders: 5 });
    const slots = await withBusiness(agua.id, (tx) => listSlots(tx, agua, { neighborhoodId: id, units: 1 }));
    expect(slots.some((s) => s.bookable)).toBe(true);
  });

  it("cambiar el horario cierra las ventanas viejas sin pedidos", async () => {
    const id = (await withBusiness(agua.id, (tx) => listNeighborhoodsAdmin(tx))).find((n) => n.name === "Vista Hermosa")!.id;
    await withBusiness(agua.id, (tx) => saveNeighborhood(tx, agua, {
      id, name: "Vista Hermosa", postalCode: "62290", feeCents: 500, active: true,
      windows: [{ weekdays: [1, 2, 3, 4, 5, 6], start: "15:00", end: "17:00" }],
    }));
    const slots = await withBusiness(agua.id, (tx) => listSlots(tx, agua, { neighborhoodId: id, units: 1 }));
    expect(slots.filter((s) => s.start_time === "11:00:00").every((s) => !s.bookable)).toBe(true);
    expect(slots.some((s) => s.start_time === "15:00:00" && s.bookable)).toBe(true);
  });

  it("no permite dos colonias con el mismo nombre ni horarios al revés", async () => {
    await expect(withBusiness(agua.id, (tx) => saveNeighborhood(tx, agua, {
      name: "cuernavaca centro", postalCode: "62000", feeCents: 0, active: true, windows: [{ weekdays: [1], start: "10:00", end: "11:00" }] }))).rejects.toThrow(/nombre/);
    await expect(withBusiness(agua.id, (tx) => saveNeighborhood(tx, agua, {
      name: "San Cristóbal", postalCode: "62230", feeCents: 0, active: true, windows: [{ weekdays: [1], start: "12:00", end: "11:00" }] }))).rejects.toThrow(/horarios/);
  });

  it("solo acepta colonias reales del catálogo de SEPOMEX", async () => {
    const save = (name: string, postalCode: string) => withBusiness(agua.id, (tx) => saveNeighborhood(tx, agua, {
      name, postalCode, feeCents: 0, active: false, windows: [] }));
    await expect(save("Inventada", "62230")).rejects.toThrow(/no está en el código postal 62230/);
    await expect(save("Maravillas", "00000")).rejects.toThrow(/no existe/);
    await expect(save("Maravillas", "")).rejects.toThrow(/código postal/);
    const id = await save("san cristobal", "62230"); // sin acento: se guarda con el nombre oficial
    const n = (await withBusiness(agua.id, (tx) => listNeighborhoodsAdmin(tx))).find((x) => x.id === id)!;
    expect(n).toMatchObject({ name: "San Cristóbal", municipality: "Cuernavaca", settlement_kind: "Colonia" });
  });

  it("los vecinos se anotan en lista de espera, agrupados y sin duplicar", async () => {
    await withBusiness(agua.id, async (tx) => {
      await addCoverageRequest(tx, agua, { phone: "5553330001", postalCode: "62250", colonia: "tezontepec" });
      await addCoverageRequest(tx, agua, { phone: "5553330001", postalCode: "62250", colonia: "tezontepec" });
    });
    const demand = await withBusiness(agua.id, (tx) => listCoverageDemand(tx));
    const lomas = demand.find((d) => d.colonia === "Tezontepec")!; // nombre oficial aunque lo escriban en minúsculas
    expect(lomas.requests).toBe(2); // 1 de la demo + 1 nuevo
    expect(await withBusiness(manantial.id, (tx) => listCoverageDemand(tx))).toHaveLength(0);
    expect(await withBusiness(agua.id, (tx) => resolveCoverage(tx, "Tezontepec"))).toBe(2);
  });
});

describe("reparto y cierre de entrega", () => {
  async function newOrder(qty = 2, empties = 1) {
    const today = localNow(agua.timezone).date;
    return withBusiness(agua.id, async (tx) => {
      let date = addDays(today, 1);
      while (new Date(date + "T12:00:00Z").getUTCDay() === 0) date = addDays(date, 1);
      const slot = (await listSlots(tx, agua, { neighborhoodId: ids.centro, units: qty, fromDate: date, days: 1 })).find((s) => s.bookable)!;
      const r = await confirmOrder(tx, agua, {
        idempotencyKey: key(), customer: { name: "Lalo Ruiz", phone: "5566" + String(Math.floor(Math.random() * 1e6)).padStart(6, "0") },
        address: { street: "Calle 1", extNumber: "2", neighborhoodId: ids.centro }, items: [{ productId: ids.g20, qty }],
        emptiesReturned: empties, slotId: slot.id, paymentMethod: "cash", channel: "web", privacyAccepted: true, actor: { type: "customer" },
      });
      return { order: r.order, date };
    });
  }

  it("el repartidor toma, sale en camino y cierra: actualiza cobro, vacíos y envases prestados", async () => {
    const { order, date } = await newOrder(2, 1);
    let route = await withBusiness(agua.id, (tx) => routeForDriver(tx, date, ids.pedro));
    expect(route.free.some((o) => o.id === order.id)).toBe(true);
    await withBusiness(agua.id, (tx) => takeOrder(tx, agua, order.id, ids.pedro));
    await expect(withBusiness(agua.id, (tx) => takeOrder(tx, agua, order.id, ids.luis))).rejects.toThrow(/Otro repartidor/);
    const ow = await withBusiness(agua.id, (tx) => markOnTheWay(tx, agua, order.id, ids.pedro));
    expect(ow.delivery_status).toBe("out_for_delivery");
    const closed = await withBusiness(agua.id, (tx) => closeDelivery(tx, agua, order.id, ids.pedro,
      { deliveredUnits: 2, emptiesReceived: 1, cashReceivedCents: order.total_cents }));
    expect(closed).toMatchObject({ delivery_status: "delivered", payment_status: "cash_received" });
    // Repetir no cambia saldos
    await withBusiness(agua.id, (tx) => closeDelivery(tx, agua, order.id, ids.pedro, { deliveredUnits: 2, emptiesReceived: 0, cashReceivedCents: 0 }));
    const lent = await admin(async (c) => (await c.query("SELECT units_lent FROM customers WHERE id=$1", [order.customer_id])).rows[0].units_lent);
    expect(lent).toBe(1);
    const sum = await withBusiness(agua.id, (tx) => driverDaySummary(tx, date, ids.pedro));
    expect(sum).toMatchObject({ delivered: 1, units: 2, empties: 1, cashCents: order.total_cents });
    route = await withBusiness(agua.id, (tx) => routeForDriver(tx, date, ids.pedro));
    expect(route.done.some((o) => o.id === order.id)).toBe(true);
  });

  it("entrega parcial y entrega fallida", async () => {
    const a = await newOrder(3, 3);
    const p = await withBusiness(agua.id, (tx) => closeDelivery(tx, agua, a.order.id, ids.luis, { deliveredUnits: 2, emptiesReceived: 2, cashReceivedCents: 5000 }));
    expect(p.delivery_status).toBe("partial");
    await expect(withBusiness(agua.id, (tx) => closeDelivery(tx, agua, (a.order.id), ids.luis, { deliveredUnits: 9, emptiesReceived: 0, cashReceivedCents: 0 })))
      .resolves.toBeTruthy(); // ya cerrado: idempotente
    const b = await newOrder(1, 1);
    await withBusiness(agua.id, (tx) => failDelivery(tx, agua, b.order.id, ids.luis, "No había nadie"));
    const st = await admin(async (c) => (await c.query("SELECT delivery_status, failure_reason FROM orders WHERE id=$1", [b.order.id])).rows[0]);
    expect(st).toEqual({ delivery_status: "failed", failure_reason: "No había nadie" });
  });

  it("valida cantidades del cierre", async () => {
    const { order } = await newOrder(1, 0);
    await expect(withBusiness(agua.id, (tx) => closeDelivery(tx, agua, order.id, ids.pedro, { deliveredUnits: 5, emptiesReceived: 0, cashReceivedCents: 0 })))
      .rejects.toThrow(/Entregados/);
  });
});
