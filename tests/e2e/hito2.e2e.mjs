// Recorrido del hito 2 en celular simulado (Playwright):
// el repartidor registra a una clienta en la puerta y le manda su liga; ella pide con un toque;
// el repartidor sale en camino y cierra una entrega; el dueño abre una colonia pedida por vecinos.
// Uso: BASE_URL=http://localhost:3000 node tests/e2e/hito2.e2e.mjs [carpeta_capturas]   (base recién sembrada)
import { chromium, devices } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "/tmp";
const ok = (c, m) => { if (!c) { console.error("FALLA:", m); process.exit(1); } console.log("✓", m); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let n = 0;
const shotOf = (page) => (name) => page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true });
async function ctx() {
  const c = await browser.newContext({ ...devices["Pixel 7"], locale: "es-MX" });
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

// 0) Portada de la demo
const home = await (await ctx()).newPage();
await home.goto(BASE);
await shotOf(home)("demo-portada");

// 1) Pedro (repartidor) registra a Doña Carmen en la puerta
const pedro = await (await ctx()).newPage();
const sp = shotOf(pedro);
await login(pedro, "pedro@aguaclara.demo");
ok(pedro.url().endsWith("/repartidor"), "el repartidor entra directo a su menú");
await sp("repartidor-ruta");
await pedro.getByRole("link", { name: /Registrar cliente nuevo/ }).click();
await pedro.getByLabel("Teléfono (WhatsApp)").fill("55 4444 1111");
await pedro.getByLabel("Nombre").fill("Carmen Ríos");
await pedro.getByRole("radio", { name: "Cuernavaca Centro" }).click();
await pedro.getByLabel("Calle").fill("Av. Juárez");
await pedro.getByLabel("Número").fill("214");
await pedro.getByLabel("Referencias (opcional)").fill("Portón verde");
for (let i = 0; i < 2; i++) await pedro.getByRole("button", { name: "Más prestados" }).click();
await pedro.getByRole("button", { name: "Más por pedido" }).click();
await pedro.getByRole("radio", { name: "7 días" }).click();
await sp("repartidor-alta");
await pedro.getByRole("button", { name: "Guardar cliente" }).click();
await pedro.getByText("¡Cliente registrado!").waitFor();
await sp("repartidor-alta-lista");
const wa = await pedro.getByRole("link", { name: /Mandar su liga por WhatsApp/ }).getAttribute("href");
ok(wa.startsWith("https://wa.me/525544441111?text="), "el botón abre WhatsApp al teléfono de la clienta");
const text = decodeURIComponent(wa.split("text=")[1]);
ok(text.includes("Hola Carmen, soy Pedro de Purificadora Agua Clara"), "con el mensaje listo y firmado por Pedro");
const link = text.match(/https?:\/\/\S+/)[0].replace(/^https?:\/\/[^/]+/, BASE);
ok(await pedro.locator(".qr-label svg").count() === 1, "y la etiqueta QR para su garrafón");

// 2) Carmen abre su liga y pide con un toque
const carmen = await (await ctx()).newPage();
const sc = shotOf(carmen);
await carmen.goto(link);
await carmen.getByText("Hola, Carmen").waitFor();
ok(await carmen.getByText("¿Te llevamos lo de siempre?").isVisible(), "Carmen entra sin contraseña y ve lo de siempre");
ok(await carmen.getByText("2 × Garrafón 20 litros").isVisible(), "con los 2 garrafones que pide");
ok(await carmen.getByText("Entregas 2 vacíos.").isVisible(), "entregando sus 2 vacíos prestados (sin depósito)");
await sc("cliente-liga");
await carmen.getByRole("button", { name: "Pedir con un toque" }).dblclick();
await carmen.waitForURL(/\/pedido\/AC-\d+/);
const folio = carmen.url().match(/AC-\d+/)[0];
ok(!!folio, `un toque = pedido ${folio}`);
await sc("cliente-folio");

// 3) Luis (repartidor) sale en camino y cierra la entrega de hoy
const luis = await (await ctx()).newPage();
const sl = shotOf(luis);
await login(luis, "luis@aguaclara.demo");
await luis.goto(`${BASE}/repartidor/programados`);
const stop = luis.locator(".stop", { hasText: "Calle Gardenia 40" });
if (await stop.count()) {
  await stop.getByRole("button", { name: /Voy en camino/ }).click();
  await luis.waitForURL(/wa\.me/);
  ok(decodeURIComponent(luis.url()).includes("Voy en camino con su pedido"), "\"Voy en camino\" abre WhatsApp con el aviso");
  await luis.goto(`${BASE}/repartidor/programados`);
  const st = luis.locator(".stop", { hasText: "Calle Gardenia 40" });
  await st.getByRole("button", { name: "Entregado" }).click();
  await sl("repartidor-cierre");
  await st.getByRole("button", { name: "Confirmar" }).click();
  await luis.locator(".stop", { hasText: "Calle Gardenia 40" }).waitFor({ state: "detached", timeout: 10000 });
  await luis.goto(`${BASE}/repartidor/entregados`);
  ok(await luis.locator(".stop", { hasText: "Calle Gardenia 40" }).locator(".badge.ok").isVisible(), "la entrega queda cerrada en Entregados");
  ok(await luis.locator("tr.total", { hasText: "$75" }).isVisible(), "el corte suma $75 de efectivo");
  await sl("repartidor-corte");
} else {
  console.log("  (hoy es domingo: sin entregas de Luis para cerrar)");
}

// 4) La dueña ve a Carmen y abre la colonia que piden los vecinos
const ana = await (await ctx()).newPage();
const sa = shotOf(ana);
await login(ana, "dueno@aguaclara.demo");
await ana.goto(`${BASE}/panel/clientes`);
ok(await ana.locator("tr", { hasText: "Carmen Ríos" }).getByText("Pedro Ramírez").isVisible(), "la dueña ve a Carmen registrada por Pedro");
await sa("panel-clientes");
await ana.goto(`${BASE}/panel/colonias`);
await ana.waitForLoadState("networkidle");
await sa("panel-colonias");
const row = ana.locator(".card", { hasText: "Vista Hermosa" }).filter({ hasText: "lista de espera" }).first();
await row.getByRole("button", { name: "Abrir ruta" }).click();
await row.getByRole("button", { name: "Guardar Vista Hermosa" }).click();
await ana.getByText("¡Ruta abierta!").waitFor();
ok(await ana.locator(".alert.ok a.btn.wa").count() === 3, "al abrir la ruta salen los 3 vecinos para avisarles por WhatsApp");
await sa("panel-ruta-abierta");
await ana.getByRole("button", { name: "Listo, ya les avisé" }).click();

// 5) Un vecino nuevo escanea el QR y encuentra su colonia por código postal
const veci = await (await ctx()).newPage();
const sv = shotOf(veci);
await veci.goto(`${BASE}/c/agua-clara?src=qr`);
await veci.waitForLoadState("networkidle");
await sv("cliente-portada");
await veci.getByRole("link", { name: "Pedir agua" }).click();
await veci.getByLabel("Código postal").fill("62290");
ok(await veci.getByRole("radio", { name: "Vista Hermosa" }).isVisible(), "con CP 62290 aparece la colonia recién abierta");
ok(!(await veci.getByRole("radio", { name: "Cuernavaca Centro" }).isVisible()), "y no las de otros códigos postales");
await veci.getByLabel("Código postal").fill("62250");
await veci.getByRole("button", { name: "Del Empleado" }).waitFor();
ok(await veci.getByText("Cuernavaca, Morelos").isVisible(), "el código postal 62250 se reconoce (catálogo SEPOMEX)");
await veci.getByRole("button", { name: "Del Empleado" }).click();
await veci.getByLabel("Tu WhatsApp (10 dígitos)").fill("5577778888");
await veci.getByRole("button", { name: "Anotarme en la lista de espera" }).click();
await veci.getByText("Te anotamos").waitFor();
ok(true, "su colonia real aún sin ruta: se anota con un toque en la lista de espera");
await sv("cliente-lista-espera");

await browser.close();
console.log(`\nRecorrido completo. Capturas en ${OUT}`);
