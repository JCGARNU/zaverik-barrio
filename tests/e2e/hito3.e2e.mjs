// Recorrido del hito 3 (Playwright): menús de repartidor y dueño, alertas de consumo en rojo hasta el OK,
// asignar pendientes con un toque, alta y baja de repartidores y colonias reales por código postal.
// Uso: BASE_URL=http://localhost:3000 node tests/e2e/hito3.e2e.mjs [carpeta_capturas]   (base recién sembrada)
import { chromium, devices } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "/tmp";
const ok = (c, m) => { if (!c) { console.error("FALLA:", m); process.exit(1); } console.log("✓", m); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let n = 0;
const shotOf = (page) => (name) => page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true });
async function ctx(opts = devices["Pixel 7"]) {
  const c = await browser.newContext({ ...opts, locale: "es-MX" });
  await c.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>WhatsApp</h1>" }));
  return c;
}
async function login(page, email) {
  await page.goto(`${BASE}/panel/login`);
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill("demo1234");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForLoadState("networkidle");
}

// 1) Pedro: menú y alerta de consumo
const pc = await ctx();
const pedro = await pc.newPage();
const sp = shotOf(pedro);
await login(pedro, "pedro@aguaclara.demo");
ok(await pedro.getByRole("link", { name: /Programados/ }).isVisible(), "el repartidor ve su menú");
const alertTile = pedro.locator("a.tile", { hasText: "Alertas de consumo" });
ok(await alertTile.evaluate((e) => e.classList.contains("alert")), "el mosaico de alertas está en rojo");
await sp("repartidor-menu");
await alertTile.click();
const rosa = pedro.locator(".alert-card", { hasText: "Rosa Hernández" });
await rosa.waitFor();
ok(!(await pedro.locator(".alert-card", { hasText: "Carlos Medina" }).count()), "solo ve las alertas de sus colonias");
const popup = pedro.waitForEvent("popup");
await rosa.getByRole("button", { name: "Mandar WhatsApp" }).click();
const wa = await popup;
const text = decodeURIComponent(wa.url());
ok(text.includes("wa.me/525551110001") && text.includes("Ya te toca tu agua (2 garrafones)"), "el WhatsApp sale al cliente con el recordatorio y su liga");
await wa.close();
await rosa.getByText("Falta el OK").waitFor();
ok(await rosa.locator(".pill.red").isVisible(), "después del WhatsApp sigue en rojo");
await sp("repartidor-alerta");
await rosa.getByRole("button", { name: "OK · Va a pedir" }).click();
await pedro.locator(".alert-card.done", { hasText: "Rosa Hernández" }).waitFor();
ok(true, "con el OK se quita el rojo y pasa a resueltas");
await sp("repartidor-alerta-ok");

await pedro.goto(`${BASE}/repartidor/programados`);
ok(await pedro.locator(".day-strip .day").count() === 7, "programados muestra 7 días con viajes y garrafones");
await sp("repartidor-programados");
await pedro.goto(`${BASE}/repartidor/clientes`);
ok(await pedro.getByText("Rosa Hernández").isVisible(), "mis clientes muestra los de sus colonias");
await sp("repartidor-clientes");

// 2) La dueña: menú, pendientes, repartidores, resumen
const desk = { viewport: { width: 1280, height: 900 } };
const ana = await (await ctx(desk)).newPage();
const sa = shotOf(ana);
await login(ana, "dueno@aguaclara.demo");
ok(await ana.locator("a.tile").count() >= 9, "la dueña ve su menú en mosaicos");
await sa("dueno-menu");

await ana.goto(`${BASE}/panel/pendientes`);
const first = ana.locator(".stop").first();
await first.waitFor();
const folio = await first.getAttribute("data-folio");
ok(await first.getByRole("button", { name: /Luis · su ruta/ }).isVisible(), "sugiere al repartidor de la colonia");
await sa("dueno-pendientes");
await first.getByRole("button", { name: /Luis/ }).click();
await ana.locator(`.stop[data-folio="${folio}"] .chip.on`).waitFor();
await ana.reload();
ok(!(await ana.locator(`.stop[data-folio="${folio}"]`).count()), `con un toque ${folio} queda asignado a Luis`);

await ana.goto(`${BASE}/panel/repartidores`);
await ana.getByLabel("Nombre").fill("Toño Díaz");
await ana.getByLabel("Correo (con este entra)").fill("tono@aguaclara.demo");
await ana.getByLabel("WhatsApp (10 dígitos, opcional)").fill("5550404040");
await ana.getByLabel("Contraseña (mínimo 6)").fill("toño123");
await ana.getByRole("button", { name: "Dar de alta" }).click();
await ana.getByText("Toño Díaz ya puede entrar").waitFor();
ok(true, "da de alta a un repartidor nuevo");
await ana.getByLabel("Repartidor de Maravillas").selectOption({ label: "Toño Díaz" });
await ana.waitForTimeout(800);
await ana.reload();
ok((await ana.locator('[data-driver="tono@aguaclara.demo"]').innerText()).includes("Maravillas"), "le asigna la colonia Maravillas");
await sa("dueno-repartidores");
const tono = ana.locator('[data-driver="tono@aguaclara.demo"]');
await tono.getByRole("button", { name: "Dar de baja" }).click();
await tono.getByRole("button", { name: "Sí, dar de baja" }).click();
await tono.getByText("Dado de baja").waitFor();
ok(true, "y lo puede dar de baja");

await ana.goto(`${BASE}/panel/alertas`);
ok(await ana.locator(".alert-card:not(.done)", { hasText: "Carlos Medina" }).isVisible(), "la dueña ve todas las alertas abiertas");
ok(await ana.locator(".alert-card.done", { hasText: "Rosa Hernández" }).isVisible(), "y la que Pedro ya resolvió");
await sa("dueno-alertas");
await ana.goto(`${BASE}/panel/hoy`);
await sa("dueno-hoy");
await ana.goto(`${BASE}/panel/resumen`);
ok(await ana.getByText("Efectivo cobrado").isVisible(), "resumen del día con efectivo, entregas y vacíos");
await sa("dueno-resumen");
await ana.goto(`${BASE}/panel/reparto`);
await sa("dueno-reparto");

// 3) Colonias reales: alta por código postal
await ana.goto(`${BASE}/panel/colonias`);
await ana.waitForLoadState("networkidle");
const form = ana.locator("form.card", { hasText: "Agregar colonia" }).first();
if (await form.count()) {
  await form.getByLabel("Código postal").fill("62230");
  await form.getByRole("radio", { name: /San Cristóbal/ }).click();
  ok(await form.getByText("Cuernavaca, Morelos").isVisible(), "al escribir el CP salen sus colonias oficiales");
  await sa("dueno-colonia-real");
  await form.getByRole("button", { name: "Guardar San Cristóbal" }).click();
  await ana.waitForTimeout(1200);
  await ana.reload();
  ok(await ana.getByText("San Cristóbal").first().isVisible(), "la colonia real queda dada de alta");
}

await browser.close();
console.log(`\nRecorrido completo. Capturas en ${OUT}`);
