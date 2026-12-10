// Recorrido del hito 1 en un celular simulado (Playwright):
// María abre el QR, pide 2 garrafones para mañana y obtiene folio; el dueño ve el mismo
// folio, precio y horario en su calendario; el segundo comercio no puede verlo.
// Uso: BASE_URL=http://localhost:3000 node tests/e2e/hito1.e2e.mjs [carpeta_capturas]
import { chromium, devices } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "/tmp";
const ok = (c, m) => { if (!c) { console.error("FALLA:", m); process.exit(1); } console.log("✓", m); };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const phone = await browser.newContext({ ...devices["Pixel 7"], locale: "es-MX" });
const page = await phone.newPage();
let n = 0;
const shot = (name) => page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true });

// 1) María escanea el QR
await page.goto(`${BASE}/c/agua-clara?src=qr`);
await shot("portada");
ok(await page.getByText("Pedir agua").isVisible(), "la portada muestra Pedir agua");
await page.getByRole("link", { name: "Programar entrega" }).click();

// 2) Domicilio
await page.getByLabel("Nombre").fill("María López");
await page.getByLabel("Teléfono (10 dígitos)").fill("55 9876 5432");
await page.getByLabel("Código postal").fill("62000");
await page.getByRole("radio", { name: "Cuernavaca Centro" }).click();
await page.getByLabel("Calle").fill("Calle Juárez");
await page.getByLabel("Número").fill("45");
await page.getByLabel("Referencias (opcional)").fill("Casa amarilla");
await shot("domicilio");
await page.getByRole("button", { name: "Continuar" }).click();

// 3) Dos garrafones de 20 L, entrega dos vacíos
await page.getByRole("button", { name: "Agregar Garrafón 20 litros" }).click();
await shot("producto");
await page.getByRole("button", { name: "Continuar" }).click();

// 4) Mañana (o el siguiente día con servicio), primera ventana con cupo
const chip = page.locator(".chip", { hasText: "Mañana" });
if (await chip.count()) await chip.click();
const firstWindow = page.locator("button.choice:not([disabled])").first();
const windowText = (await firstWindow.locator("strong").innerText()).trim();
await firstWindow.click();
await shot("horario");
await page.getByRole("button", { name: "Continuar" }).click();

// 5) Efectivo
await page.getByRole("button", { name: /Efectivo/ }).click();
await page.getByRole("button", { name: "Continuar" }).click();

// 6) Revisar y confirmar
await page.getByText("Total").first().waitFor();
const total = (await page.locator(".sum tr.total td").last().innerText()).trim();
ok(total === "$50", `el total es $50 (${total})`);
await page.getByRole("checkbox").check();
await shot("resumen");
const confirm = page.getByRole("button", { name: /Confirmar pedido/ });
await confirm.dblclick(); // doble toque
await page.waitForURL(/\/pedido\/AC-\d+/);
await shot("folio");
const folio = (await page.locator(".folio").innerText()).trim();
const fecha = (await page.locator(".card strong").first().innerText()).trim();
ok(/^AC-\d{4}$/.test(folio), `María recibió folio ${folio} para ${fecha}, ${windowText}`);

// 7) El dueño ve el mismo folio en el calendario
const owner = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-MX" })).newPage();
await owner.goto(`${BASE}/panel/login`);
await owner.getByLabel("Correo").fill("dueno@aguaclara.demo");
await owner.getByLabel("Contraseña").fill("demo1234");
await owner.getByRole("button", { name: "Entrar" }).click();
await owner.waitForURL(/\/panel$/);
await owner.goto(`${BASE}/panel/calendario`);
const orderDate = await page.evaluate(() => document.querySelector(".card strong")?.textContent ?? "");
// Navega hasta la fecha del pedido (hoy o los próximos días)
let card = owner.locator(`[data-folio="${folio}"]`);
for (let i = 0; i < 7 && !(await card.count()); i++) {
  await owner.getByRole("link", { name: "Día siguiente" }).click();
  await owner.waitForLoadState("networkidle");
  card = owner.locator(`[data-folio="${folio}"]`);
}
ok(await card.count() === 1, `el calendario del dueño muestra ${folio} una sola vez (doble toque = un pedido)`);
const cardText = await card.innerText();
ok(cardText.includes("$50"), "con el mismo precio ($50)");
const win = await card.locator("xpath=ancestor::div[contains(concat(' ',@class,' '),' win ')][1]").locator("header strong").innerText();
ok(win.trim() === windowText, `en la misma ventana (${win.trim()})`);
ok(cardText.includes("María López") && cardText.includes("Calle Juárez 45"), "con el cliente y domicilio de María");
await card.scrollIntoViewIfNeeded();
await owner.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-calendario-dueno.png`, fullPage: true });
console.log("  fecha del pedido según María:", orderDate);

// 8) El segundo comercio no puede consultarlo
const other = await (await browser.newContext({ locale: "es-MX" })).newPage();
await other.goto(`${BASE}/panel/login`);
await other.getByLabel("Correo").fill("dueno@manantial.demo");
await other.getByLabel("Contraseña").fill("demo1234");
await other.getByRole("button", { name: "Entrar" }).click();
await other.waitForURL(/\/panel$/);
await other.goto(`${BASE}/panel/calendario`);
let seen = false;
for (let i = 0; i < 7; i++) {
  if (await other.locator(`[data-folio="${folio}"]`).count()) seen = true;
  await other.getByRole("link", { name: "Día siguiente" }).click();
  await other.waitForLoadState("networkidle");
}
ok(!seen, "el panel de Manantial del Valle no muestra el pedido");
await other.goto(`${BASE}/c/manantial/pedido/${folio}`);
ok(await other.getByText("Pedido privado").isVisible(), "ni por enlace con el folio en el otro comercio");
const stranger = await (await browser.newContext({ ...devices["Pixel 7"] })).newPage();
await stranger.goto(`${BASE}/c/agua-clara/pedido/${folio}`);
ok(await stranger.getByText("Pedido privado").isVisible(), "otra persona con solo el folio no ve el pedido");

await browser.close();
console.log(`\nRecorrido completo. Capturas en ${OUT}`);
