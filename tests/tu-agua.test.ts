import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool, withBusiness } from "@/lib/db";
import { listAlerts, refreshAlerts } from "@/core/alerts";
import { WATER_FACTS, householdGoal, setHouseholdSize, waterSummary } from "@/core/water";
import type { Business } from "@/core/business";
import { loadBusiness, resetDb } from "./helpers";

let agua: Business;
let manantial: Business;
const TODAY = "2026-12-10";
const idOf = (name: string) => withBusiness(agua.id, async (tx) =>
  (await tx.query("SELECT id FROM customers WHERE name = $1", [name])).rows[0].id as string);

beforeAll(async () => {
  await resetDb();
  agua = await loadBusiness("agua-clara");
  manantial = await loadBusiness("manantial");
});
afterAll(async () => { await pool().end(); });

describe("plus Tu agua", () => {
  it("A: suma el agua entregada del mes; si este mes aún no hay entregas, muestra el anterior", async () => {
    const rosa = await idOf("Rosa Hernández");
    const w = await withBusiness(agua.id, (tx) => waterSummary(tx, rosa, TODAY));
    expect(w.month).toMatchObject({ month: "2026-11", liters: 160, units: 8, glasses: 640, prevLiters: 0, last30Liters: 80 });
    expect(w.month!.weeks.map((x) => x.liters)).toEqual([40, 40, 40, 40]);
    expect(w.unitLiters).toBe(20);
  });

  it("A: no cuenta pedidos fallidos ni de otro comercio", async () => {
    const carlos = await idOf("Carlos Medina");
    const w = await withBusiness(agua.id, (tx) => waterSummary(tx, carlos, TODAY));
    expect(w.month).toMatchObject({ month: "2026-11", liters: 40, units: 2 });
    const otro = await withBusiness(manantial.id, (tx) => waterSummary(tx, carlos, TODAY));
    expect(otro.month).toBeNull();
  });

  it("B: la meta usa 2 L por persona y dice cuánto dura un garrafón", () => {
    expect(householdGoal(4, 20, 80)).toEqual({ dailyLiters: 8, daysPerUnit: 2.5, coverage: 33 });
    expect(householdGoal(1, 20, null)).toEqual({ dailyLiters: 2, daysPerUnit: 10, coverage: null });
  });

  it("B: las personas en casa se guardan y estiman la alerta cuando no hay hábito ni historial", async () => {
    const carlos = await idOf("Carlos Medina");
    await withBusiness(agua.id, async (tx) => {
      await tx.query("UPDATE customers SET reorder_days = NULL WHERE id = $1", [carlos]);
      await setHouseholdSize(tx, carlos, 2);
    });
    const w = await withBusiness(agua.id, (tx) => waterSummary(tx, carlos, TODAY));
    expect(w.householdSize).toBe(2);
    const { open } = await withBusiness(agua.id, async (tx) => {
      await refreshAlerts(tx, agua, TODAY);
      return listAlerts(tx, { driverId: null, today: TODAY, timezone: agua.timezone });
    });
    // 2 garrafones × 20 L ÷ (2 personas × 2 L) = 10 días desde el 27-nov.
    expect(open.find((a) => a.customer_id === carlos)).toMatchObject({ cycle_days: 10, cycle_source: "household", due_date: "2026-12-07" });
  });

  it("C: cada dato curioso trae su fuente", () => {
    expect(WATER_FACTS.length).toBeGreaterThanOrEqual(5);
    for (const f of WATER_FACTS) {
      expect(f.source).toBeTruthy();
      if (f.url) expect(f.url).toMatch(/^https:\/\//);
    }
  });
});
