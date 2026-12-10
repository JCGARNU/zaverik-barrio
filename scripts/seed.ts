// Datos de demostración ficticios: "Purificadora Agua Clara, por Zaverik" y un segundo
// comercio ("Manantial del Valle") para probar el aislamiento de datos.
// Las fechas se calculan respecto a hoy en la zona del comercio.
import pg from "pg";
import { loadEnv } from "./env";
import { hashPassword } from "../src/lib/auth";
import { addDays, localNow, weekday } from "../src/lib/format";

loadEnv();
const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("Falta DATABASE_URL");

export const DEMO_PASSWORD = "demo1234";

type W = { weekdays: number[]; start: string; end: string; maxOrders?: number; maxUnits?: number };

export async function seed(client: pg.Client | pg.PoolClient, now = new Date()) {
  const tz = "America/Mexico_City";
  const today = localNow(tz, now).date;
  const pwd = hashPassword(DEMO_PASSWORD);

  async function business(slug: string, name: string, prefix: string, color: string, phone: string, tagline: string) {
    const { rows } = await client.query(
      `INSERT INTO businesses (slug, name, folio_prefix, folio_seq, primary_color, phone, tagline, timezone)
       VALUES ($1,$2,$3,1040,$4,$5,$6,$7) RETURNING id`, [slug, name, prefix, color, phone, tagline, tz]);
    return rows[0].id as string;
  }
  async function user(b: string, name: string, email: string, role: string, phone?: string) {
    const { rows } = await client.query(
      `INSERT INTO app_users (business_id, name, email, role, password_hash, phone) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [b, name, email, role, pwd, phone ?? null]);
    return rows[0].id as string;
  }
  async function hood(b: string, name: string, sort: number, windows: W[], fee = 0, cp: string | null = null) {
    const { rows } = await client.query(
      `INSERT INTO neighborhoods (business_id, name, sort, delivery_fee_cents, postal_code) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [b, name, sort, fee, cp]);
    const id = rows[0].id as string;
    for (const w of windows) for (const d of w.weekdays) {
      await client.query(
        `INSERT INTO window_templates (business_id, neighborhood_id, weekday, start_time, end_time, max_orders, max_units)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [b, id, d, w.start, w.end, w.maxOrders ?? null, w.maxUnits ?? null]);
    }
    return id;
  }
  async function product(b: string, name: string, liters: number, price: number, deposit: number, returnable: boolean, sort: number) {
    const { rows } = await client.query(
      `INSERT INTO products (business_id, name, liters, price_cents, deposit_cents, returnable, sort)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [b, name, liters, price * 100, deposit * 100, returnable, sort]);
    return rows[0].id as string;
  }
  async function customer(b: string, name: string, phone: string, lent = 0, via = "web", reorderDays: number | null = null) {
    const { rows } = await client.query(
      `INSERT INTO customers (business_id, name, phone, privacy_accepted_at, units_lent, created_via, reorder_days)
       VALUES ($1,$2,$3, now(), $4, $5, $6) RETURNING id`, [b, name, phone, lent, via, reorderDays]);
    return rows[0].id as string;
  }
  async function address(b: string, c: string, street: string, num: string, hoodId: string, refs: string | null, label = "Casa") {
    const { rows } = await client.query(
      `INSERT INTO addresses (business_id, customer_id, label, street, ext_number, neighborhood_id, refs)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [b, c, label, street, num, hoodId, refs]);
    return rows[0].id as string;
  }

  // Inserta un pedido directo (historial y estados de demo) reservando su cupo.
  async function order(o: {
    b: string; c: string; a: string; hoodId: string; date: string; start: string;
    productId: string; productName: string; liters: number; price: number; qty: number; empties: number; deposit?: number;
    status: string; pay: "cash" | "transfer"; payStatus: string; channel: string; source?: string; driver?: string | null;
    delivered?: number; returned?: number; cancelReason?: string;
  }) {
    const { rows: slotRows } = await client.query(
      `SELECT s.id, s.start_time, s.end_time FROM slots s WHERE s.neighborhood_id = $1 AND s.date = $2 AND s.start_time = $3`,
      [o.hoodId, o.date, o.start]);
    let slot = slotRows[0];
    if (!slot) {
      const wd = weekday(o.date);
      const { rows: t } = await client.query(
        `SELECT start_time, end_time, max_orders, max_units FROM window_templates WHERE neighborhood_id=$1 AND start_time=$2
         ORDER BY abs(weekday - $3) LIMIT 1`, [o.hoodId, o.start, wd]);
      const tpl = t[0];
      const ins = await client.query(
        `INSERT INTO slots (business_id, neighborhood_id, date, start_time, end_time, max_orders, max_units)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, start_time, end_time`,
        [o.b, o.hoodId, o.date, tpl.start_time, tpl.end_time, tpl.max_orders, tpl.max_units]);
      slot = ins.rows[0];
    }
    const { rows: f } = await client.query(
      "UPDATE businesses SET folio_seq = folio_seq + 1 WHERE id = $1 RETURNING folio_prefix, folio_seq", [o.b]);
    const folio = `${f[0].folio_prefix}-${f[0].folio_seq}`;
    const subtotal = o.price * 100 * o.qty;
    const deposit = (o.deposit ?? 0) * 100;
    const cancelled = o.status === "cancelled";
    const { rows } = await client.query(
      `INSERT INTO orders (business_id, folio, customer_id, address_id, slot_id, delivery_date, window_start, window_end,
        delivery_status, payment_method, payment_status, units, empties_expected, subtotal_cents, delivery_fee_cents,
        deposit_cents, total_cents, channel, source, idempotency_key, driver_id, cancelled_at, cancelled_by, cancel_reason, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0,$15,$16,$17,$18,$19,$20,$21,$22,$23, ($6::date - 1)::timestamp + time '18:00')
       RETURNING id`,
      [o.b, folio, o.c, o.a, slot.id, o.date, slot.start_time, slot.end_time, o.status, o.pay, o.payStatus, o.qty, o.empties,
       subtotal, deposit, subtotal + deposit, o.channel, o.source ?? null, "seed-" + folio, o.driver ?? null,
       cancelled ? new Date() : null, cancelled ? "customer:enlace" : null, o.cancelReason ?? null]);
    await client.query(
      `INSERT INTO order_items (business_id, order_id, product_id, name, liters, unit_price_cents, qty, delivered_qty, returned_empties)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [o.b, rows[0].id, o.productId, o.productName, o.liters, o.price * 100, o.qty, o.delivered ?? null, o.returned ?? null]);
    if (!cancelled) {
      await client.query("UPDATE slots SET reserved_orders = reserved_orders + 1, reserved_units = reserved_units + $2 WHERE id = $1",
        [slot.id, o.qty]);
    }
    return folio;
  }

  // ------------------------------------------------------------ Agua Clara
  const ac = await business("agua-clara", "Purificadora Agua Clara", "AC", "#0b6bcb", "5550101010",
    "Agua purificada a domicilio en tu colonia");
  await client.query("UPDATE businesses SET whatsapp = '5550101010' WHERE id = $1", [ac]);
  await user(ac, "Ana Martínez (dueña)", "dueno@aguaclara.demo", "owner", "5550101010");
  const pedro = await user(ac, "Pedro Ramírez", "pedro@aguaclara.demo", "driver", "5550202020");
  const luis = await user(ac, "Luis Gómez", "luis@aguaclara.demo", "driver", "5550303030");

  const LV = [1, 2, 3, 4, 5], LS = [1, 2, 3, 4, 5, 6];
  const centro = await hood(ac, "Cuernavaca Centro", 1, [
    { weekdays: LS, start: "10:00", end: "12:00", maxOrders: 8, maxUnits: 20 },
    { weekdays: LS, start: "16:00", end: "18:00", maxOrders: 8, maxUnits: 20 },
  ], 0, "62000");
  const flores = await hood(ac, "Maravillas", 2, [
    { weekdays: LV, start: "09:00", end: "11:00", maxOrders: 3, maxUnits: 8 },
    { weekdays: LV, start: "12:00", end: "14:00", maxOrders: 6, maxUnits: 15 },
    { weekdays: [...LV, 6], start: "17:00", end: "19:00", maxOrders: 6, maxUnits: 15 },
  ], 0, "62230");
  const g20 = await product(ac, "Garrafón 20 litros", 20, 25, 80, true, 1);
  const g10 = await product(ac, "Garrafón 10 litros", 10, 18, 60, true, 2);
  await product(ac, "Paquete 12 botellas de 1 litro", 12, 70, 0, false, 3);
  // Una fecha bloqueada de ejemplo (en 10 días) para todo el comercio.
  await client.query("INSERT INTO blocked_dates (business_id, date, reason) VALUES ($1, $2, 'Mantenimiento de planta')",
    [ac, addDays(today, 10)]);

  // Clientes
  const rosa = await customer(ac, "Rosa Hernández", "5551110001", 2, "driver", 8);     // con historial (caso de prueba de noviembre)
  const rosaCasa = await address(ac, rosa, "Av. Hidalgo", "214", centro, "Portón verde junto a la farmacia");
  const ernesto = await customer(ac, "Ernesto Ruiz", "5551110002", 5, "driver", 4);    // casa y negocio por separado
  const ernestoCasa = await address(ac, ernesto, "Calle Jazmín", "18", flores, "Casa azul de dos pisos");
  const ernestoTienda = await address(ac, ernesto, "Calle Rosal", "5-B", flores, "Abarrotes Ruiz, cortina blanca", "Negocio");
  const lupita = await customer(ac, "Guadalupe Torres", "5551110003"); // sin historial
  const lupitaCasa = await address(ac, lupita, "Calle Morelos", "77", centro, null);
  const carlos = await customer(ac, "Carlos Medina", "5551110004", 2, "web", 7);    // con envase pendiente
  const carlosCasa = await address(ac, carlos, "Calle Tulipán", "9", flores, "Frente al parque");
  const sofia = await customer(ac, "Sofía Vargas", "5551110005", 1);
  const sofiaCasa = await address(ac, sofia, "Calle Allende", "301", centro, "Departamento 4");
  const jorge = await customer(ac, "Jorge Castillo", "5551110006", 3, "owner");
  const jorgeCasa = await address(ac, jorge, "Calle Gardenia", "40", flores, null);
  const elena = await customer(ac, "Elena Soto", "5551110007");
  const elenaCasa = await address(ac, elena, "Calle Orquídea", "12", flores, "Reja negra");

  const base = { b: ac, productId: g20, productName: "Garrafón 20 litros", liters: 20, price: 25 };
  // Historial de Rosa: 2 garrafones (40 L) el 1, 9, 16 y 24 de noviembre de 2026.
  for (const d of ["2026-11-01", "2026-11-09", "2026-11-16", "2026-11-24"]) {
    await order({ ...base, c: rosa, a: rosaCasa, hoodId: centro, date: d, start: "10:00", qty: 2, empties: 2,
      status: "delivered", pay: "cash", payStatus: "cash_received", channel: "web", source: "qr", driver: pedro, delivered: 2, returned: 2 });
  }
  // Historial de Ernesto: casa y negocio con patrones distintos.
  for (const d of ["2026-11-03", "2026-11-13", "2026-11-23"]) {
    await order({ ...base, c: ernesto, a: ernestoCasa, hoodId: flores, date: d, start: "17:00", qty: 1, empties: 1,
      status: "delivered", pay: "cash", payStatus: "cash_received", channel: "phone", driver: luis, delivered: 1, returned: 1 });
  }
  for (const d of ["2026-11-02", "2026-11-05", "2026-11-09", "2026-11-12", "2026-11-16"]) {
    await order({ ...base, c: ernesto, a: ernestoTienda, hoodId: flores, date: d, start: "12:00", qty: 4, empties: 4,
      status: "delivered", pay: "transfer", payStatus: "transfer_confirmed", channel: "phone", driver: luis, delivered: 4, returned: 4 });
  }
  // Carlos: recibió 2 llenos y devolvió 1 vacío -> 1 envase del negocio en su poder (con depósito).
  await order({ ...base, c: carlos, a: carlosCasa, hoodId: flores, date: "2026-11-27", start: "17:00", qty: 2, empties: 1, deposit: 80,
    status: "delivered", pay: "cash", payStatus: "cash_received", channel: "web", source: "qr", driver: luis, delivered: 2, returned: 1 });

  // Cada colonia tiene su repartidor (recibe las alertas de consumo de esa colonia).
  await client.query("UPDATE neighborhoods SET driver_id = $2, municipality = 'Cuernavaca', settlement_kind = 'Colonia' WHERE id = $1", [centro, pedro]);
  await client.query("UPDATE neighborhoods SET driver_id = $2, municipality = 'Cuernavaca', settlement_kind = 'Fraccionamiento' WHERE id = $1", [flores, luis]);
  await client.query("UPDATE customers SET habit_set_by = 'driver', habit_set_at = '2026-11-20', usual_units = 2 WHERE business_id = $1 AND reorder_days IS NOT NULL", [ac]);

  // Vecinos en lista de espera (colonias donde aún no se entrega).
  for (const [phone, cp, col] of [["5552220001", "62290", "Vista Hermosa"], ["5552220002", "62290", "Vista Hermosa"],
    ["5552220003", "62290", "Vista Hermosa"], ["5552220004", "62250", "Tezontepec"]]) {
    await client.query("INSERT INTO coverage_requests (business_id, phone, postal_code, colonia) VALUES ($1,$2,$3,$4)", [ac, phone, cp, col]);
  }

  // Pedidos de hoy en distintos estados (si hoy hay ventanas: lunes a sábado).
  const wdToday = weekday(today);
  if (wdToday !== 0) {
    await order({ ...base, c: sofia, a: sofiaCasa, hoodId: centro, date: today, start: "10:00", qty: 1, empties: 1,
      status: "delivered", pay: "cash", payStatus: "cash_received", channel: "web", source: "qr", driver: pedro, delivered: 1, returned: 1 });
    await order({ ...base, c: lupita, a: lupitaCasa, hoodId: centro, date: today, start: "16:00", qty: 2, empties: 0, deposit: 160,
      status: "out_for_delivery", pay: "transfer", payStatus: "transfer_pending", channel: "web", source: "enlace", driver: pedro });
    await order({ ...base, c: carlos, a: carlosCasa, hoodId: flores, date: today, start: wdToday === 6 ? "17:00" : "12:00", qty: 1, empties: 1,
      status: "failed", pay: "cash", payStatus: "pending", channel: "phone", driver: luis });
    await order({ ...base, c: jorge, a: jorgeCasa, hoodId: flores, date: today, start: "17:00", qty: 3, empties: 3,
      status: "assigned", pay: "cash", payStatus: "pending", channel: "counter", driver: luis });
    await order({ ...base, c: elena, a: elenaCasa, hoodId: flores, date: today, start: "17:00", qty: 1, empties: 1,
      status: "cancelled", pay: "cash", payStatus: "pending", channel: "web", cancelReason: "Ya compró en la tienda" });
  }

  // Mañana: una ventana llena (Maravillas 9 a 11, cupo de 3 pedidos) si mañana es lunes a viernes;
  // si no, se llena la próxima ventana de 9 a 11 disponible.
  let fullDate = addDays(today, 1);
  while (![1, 2, 3, 4, 5].includes(weekday(fullDate))) fullDate = addDays(fullDate, 1);
  for (const [c, a] of [[ernesto, ernestoTienda], [jorge, jorgeCasa], [elena, elenaCasa]] as const) {
    await order({ ...base, c, a, hoodId: flores, date: fullDate, start: "09:00", qty: 2, empties: 2,
      status: "scheduled", pay: "cash", payStatus: "pending", channel: c === ernesto ? "phone" : "web", source: c === ernesto ? undefined : "qr" });
  }

  // ------------------------------------------------------------ Segundo comercio (aislamiento)
  const mv = await business("manantial", "Purificadora Manantial del Valle", "MV", "#127a5a", "5559090909",
    "Agua de manantial purificada");
  await user(mv, "Beto Lara (dueño)", "dueno@manantial.demo", "owner");
  const sanJuan = await hood(mv, "San Juan", 1, [{ weekdays: LS, start: "09:00", end: "13:00", maxOrders: 10 }]);
  const mvG20 = await product(mv, "Garrafón 20 litros", 20, 22, 70, true, 1);
  const mvC = await customer(mv, "Cliente Manantial", "5552220001");
  const mvA = await address(mv, mvC, "Calle Pino", "3", sanJuan, null);
  let mvDate = addDays(today, 1);
  while (weekday(mvDate) === 0) mvDate = addDays(mvDate, 1);
  await order({ b: mv, c: mvC, a: mvA, hoodId: sanJuan, date: mvDate, start: "09:00", productId: mvG20, productName: "Garrafón 20 litros",
    liters: 20, price: 22, qty: 1, empties: 1, status: "scheduled", pay: "cash", payStatus: "pending", channel: "phone" });

  return { agua: ac, manantial: mv, centro, flores, g20, g10, rosa, pedro, luis, fullDate, today };
}

async function main() {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query("SELECT count(*)::int AS n FROM businesses");
  if (rows[0].n > 0 && !process.argv.includes("--force")) {
    console.log("La base ya tiene datos. Usa npm run db:reset para reiniciar la demo local.");
    await client.end();
    return;
  }
  await client.query("BEGIN");
  const r = await seed(client);
  await client.query("COMMIT");
  await client.end();
  console.log(`Demo cargada (hoy ${r.today}). Ventana llena: Maravillas 9 a 11 el ${r.fullDate}.`);
  console.log(`Panel: dueno@aguaclara.demo / ${DEMO_PASSWORD}   ·   Segundo comercio: dueno@manantial.demo / ${DEMO_PASSWORD}`);
}

if (process.argv[1]?.endsWith("seed.ts")) main().catch((e) => { console.error(e); process.exit(1); });
