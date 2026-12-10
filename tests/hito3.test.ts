import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool, withBusiness } from "@/lib/db";
import { addDays, localNow } from "@/lib/format";
import { listSlots } from "@/core/availability";
import { confirmOrder } from "@/core/orders";
import { ackAlert, countOpenAlerts, listAlerts, markAlertNotified, refreshAlerts } from "@/core/alerts";
import { assignOrder, createDriver, dayReport, listDrivers, listUnassigned, scheduleByDay, setDriverActive, setNeighborhoodDriver } from "@/core/team";
import { lookupPostalCode } from "@/core/postal";
import type { Business } from "@/core/business";
import { admin, key, loadBusiness, resetDb } from "./helpers";

let ids: Awaited<ReturnType<typeof resetDb>>;
let agua: Business;
let manantial: Business;
let today: string;

beforeAll(async () => {
  ids = await resetDb();
  agua = await loadBusiness("agua-clara");
  manantial = await loadBusiness("manantial");
  today = localNow(agua.timezone).date;
});
afterAll(async () => { await pool().end(); });

const alerts = (driverId: string | null = null) => withBusiness(agua.id, async (tx) => {
  await refreshAlerts(tx, agua, today);
  return listAlerts(tx, { driverId, today, timezone: agua.timezone });
});

async function newOrder(phone: string, name = "Cliente Prueba") {
  return withBusiness(agua.id, async (tx) => {
    let date = addDays(today, 1);
    while (new Date(date + "T12:00:00Z").getUTCDay() === 0) date = addDays(date, 1);
    const slot = (await listSlots(tx, agua, { neighborhoodId: ids.centro, units: 1, fromDate: date, days: 3 })).find((s) => s.bookable)!;
    return (await confirmOrder(tx, agua, {
      idempotencyKey: key(), customer: { name, phone }, address: { street: "Calle 1", extNumber: "2", neighborhoodId: ids.centro },
      items: [{ productId: ids.g20, qty: 1 }], emptiesReturned: 1, slotId: slot.id, paymentMethod: "cash", channel: "phone",
      actor: { type: "user", id: ids.pedro },
    })).order;
  });
}

describe("alertas de recompra", () => {
  it("salen para quien ya le toca, según su hábito o su historial, y no para quien ya tiene pedido", async () => {
    const { open } = await alerts();
    const names = open.map((a) => a.customer_name);
    expect(names).toContain("Rosa Hernández");   // cada 8 días, última entrega 24-nov
    expect(names).toContain("Carlos Medina");    // cada 7 días, última entrega 27-nov
    expect(names).not.toContain("Ernesto Ruiz"); // tiene pedido programado
    expect(names).not.toContain("Guadalupe Torres"); // tiene pedido en camino
    const rosa = open.find((a) => a.customer_name === "Rosa Hernández")!;
    expect(rosa).toMatchObject({ cycle_days: 8, cycle_source: "declared", due_date: "2026-12-02", driver_name: "Pedro Ramírez" });
    expect(await withBusiness(manantial.id, (tx) => countOpenAlerts(tx))).toBe(0);
  });

  it("cada repartidor ve las alertas de sus colonias; el dueño ve todas", async () => {
    const pedro = (await alerts(ids.pedro)).open.map((a) => a.customer_name);
    const luis = (await alerts(ids.luis)).open.map((a) => a.customer_name);
    expect(pedro).toContain("Rosa Hernández");
    expect(pedro).not.toContain("Carlos Medina");
    expect(luis).toContain("Carlos Medina");
    expect(luis).not.toContain("Rosa Hernández");
    expect(await withBusiness(agua.id, (tx) => countOpenAlerts(tx))).toBe((await alerts()).open.length);
  });

  it("sigue en rojo después del WhatsApp y se quita solo con el OK; no se repite", async () => {
    const rosa = (await alerts()).open.find((a) => a.customer_name === "Rosa Hernández")!;
    await withBusiness(agua.id, (tx) => markAlertNotified(tx, rosa.id, ids.pedro));
    let after = (await alerts()).open.find((a) => a.id === rosa.id)!;
    expect(after.status).toBe("open");
    expect(after.notified_by_name).toBe("Pedro Ramírez");
    await expect(withBusiness(agua.id, (tx) => ackAlert(tx, rosa.id, ids.pedro, "xx"))).rejects.toThrow(/qué pasó/);
    await withBusiness(agua.id, (tx) => ackAlert(tx, rosa.id, ids.pedro, "will_order"));
    const { open, done } = await alerts();
    expect(open.some((a) => a.id === rosa.id)).toBe(false);
    expect(done.find((a) => a.id === rosa.id)).toMatchObject({ status: "ok", ok_result: "will_order", ok_by_name: "Pedro Ramírez" });
  });

  it("si el cliente pide, la alerta se cierra sola", async () => {
    const carlos = (await alerts()).open.find((a) => a.customer_name === "Carlos Medina")!;
    await newOrder(carlos.customer_phone, "Carlos Medina");
    const { open, done } = await alerts();
    expect(open.some((a) => a.id === carlos.id)).toBe(false);
    expect(done.find((a) => a.id === carlos.id)).toMatchObject({ status: "ordered" });
  });

  it("un cliente registrado por el repartidor con su hábito recibe alerta cuando se cumple el plazo", async () => {
    const id = await admin(async (c) => (await c.query(
      `INSERT INTO customers (business_id, name, phone, reorder_days, usual_units, habit_set_by, habit_set_at)
       VALUES ($1, 'Nueva Vecina', '5557770001', 3, 2, 'driver', now() - interval '3 days') RETURNING id`, [agua.id])).rows[0].id);
    await admin((c) => c.query(
      "INSERT INTO addresses (business_id, customer_id, street, ext_number, neighborhood_id) VALUES ($1,$2,'Calle','1',$3)", [agua.id, id, ids.centro]));
    const a = (await alerts(ids.pedro)).open.find((x) => x.customer_id === id)!;
    expect(a).toMatchObject({ cycle_days: 3, usual_units: 2 });
  });
});

describe("repartidores y asignación", () => {
  let nuevo: string;

  it("el dueño da de alta un repartidor; el correo no se repite", async () => {
    nuevo = await withBusiness(agua.id, (tx) => createDriver(tx, agua, { name: "Toño Díaz", email: "tono@aguaclara.demo", phone: "5550404040", password: "secreto1" }));
    await expect(withBusiness(agua.id, (tx) => createDriver(tx, agua, { name: "Otro", email: "TONO@aguaclara.demo", password: "secreto1" }))).rejects.toThrow(/en uso/);
    await expect(withBusiness(agua.id, (tx) => createDriver(tx, agua, { name: "Otro", email: "x@y.mx", password: "123" }))).rejects.toThrow(/6 caracteres/);
    const list = await withBusiness(agua.id, (tx) => listDrivers(tx, today));
    expect(list.map((d) => d.name)).toEqual(expect.arrayContaining(["Toño Díaz", "Pedro Ramírez", "Luis Gómez"]));
  });

  it("el pedido se asigna solo: al repartidor que registró al cliente, si no al de la colonia", async () => {
    const reg = await admin(async (c) => (await c.query(
      `INSERT INTO customers (business_id, name, phone, registered_by, created_via) VALUES ($1, 'De Luis', '5557770010', $2, 'driver') RETURNING id`,
      [agua.id, ids.luis])).rows[0].id);
    const byLuis = await newOrder("5557770010", "De Luis");      // vive en Centro (colonia de Pedro), pero lo registró Luis
    expect(byLuis.customer_id).toBe(reg);
    const web = await newOrder("5557770011", "Llegó por QR");    // sin repartidor que lo registrara: el de la colonia
    const st = await admin(async (c) => (await c.query("SELECT id, driver_id, delivery_status FROM orders WHERE id = ANY($1)", [[byLuis.id, web.id]])).rows);
    expect(st.find((r: any) => r.id === byLuis.id)).toMatchObject({ driver_id: ids.luis, delivery_status: "assigned" });
    expect(st.find((r: any) => r.id === web.id)).toMatchObject({ driver_id: ids.pedro, delivery_status: "assigned" });
    // El dueño lo puede cambiar
    await withBusiness(agua.id, (tx) => assignOrder(tx, agua, byLuis.id, ids.pedro, ids.pedro));
    const after = await admin(async (c) => (await c.query("SELECT driver_id FROM orders WHERE id=$1", [byLuis.id])).rows[0]);
    expect(after.driver_id).toBe(ids.pedro);
  });

  it("los pendientes de asignar sugieren al repartidor de la colonia y se asignan con un toque", async () => {
    await admin((c) => c.query("UPDATE neighborhoods SET driver_id = NULL WHERE id = $1", [ids.centro]));
    const order = await newOrder("5557770002");
    await admin((c) => c.query("UPDATE neighborhoods SET driver_id = $2 WHERE id = $1", [ids.centro, ids.pedro]));
    const pend = await withBusiness(agua.id, (tx) => listUnassigned(tx, today));
    const p = pend.find((o) => o.id === order.id)!;
    expect(p.suggested_driver_id).toBe(ids.pedro);
    await withBusiness(agua.id, (tx) => assignOrder(tx, agua, order.id, nuevo, ids.pedro));
    expect((await withBusiness(agua.id, (tx) => listUnassigned(tx, today))).some((o) => o.id === order.id)).toBe(false);
    const sched = await withBusiness(agua.id, (tx) => scheduleByDay(tx, today, 7, nuevo));
    expect(sched.reduce((a, d) => a + d.scheduled.trips, 0)).toBeGreaterThanOrEqual(1);
  });

  it("dar de baja regresa sus pedidos a pendientes, libera sus colonias y ya no se le puede asignar", async () => {
    await withBusiness(agua.id, (tx) => setNeighborhoodDriver(tx, ids.flores, nuevo));
    const released = await withBusiness(agua.id, (tx) => setDriverActive(tx, nuevo, false, today));
    expect(released).toBe(1);
    const hood = await admin(async (c) => (await c.query("SELECT driver_id FROM neighborhoods WHERE id=$1", [ids.flores])).rows[0]);
    expect(hood.driver_id).toBeNull();
    const order = (await withBusiness(agua.id, (tx) => listUnassigned(tx, today)))[0];
    await expect(withBusiness(agua.id, (tx) => assignOrder(tx, agua, order.id, nuevo, ids.pedro))).rejects.toThrow(/no está activo/);
    const login = await admin(async (c) => (await c.query("SELECT * FROM auth_find_user('tono@aguaclara.demo')")).rows);
    expect(login).toHaveLength(0);
  });

  it("el resumen del día cuadra con los pedidos de hoy", async () => {
    const r = await withBusiness(agua.id, (tx) => dayReport(tx, today, agua.timezone));
    const n = await admin(async (c) => (await c.query(
      "SELECT count(*)::int AS n FROM orders WHERE business_id=$1 AND delivery_date=$2 AND delivery_status <> 'cancelled'", [agua.id, today])).rows[0].n);
    expect(r.orders).toBe(n);
    expect(r.byDriver.reduce((a, d) => a + d.delivered, 0)).toBe(r.delivered);
  });
});

describe("colonias reales (SEPOMEX)", () => {
  it("un código postal devuelve sus colonias oficiales", async () => {
    const cp = await lookupPostalCode("62230");
    expect(cp).toMatchObject({ municipality: "Cuernavaca", state: "Morelos" });
    expect(cp!.settlements.map((s) => s.name)).toEqual(expect.arrayContaining(["Maravillas", "San Cristóbal"]));
    expect(await lookupPostalCode("00000")).toBeNull();
    expect(await lookupPostalCode("abc")).toBeNull();
  });
});
