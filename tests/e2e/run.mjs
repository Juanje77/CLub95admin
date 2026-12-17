// Prueba de punta a punta en un navegador móvil: la planilla del mes (días en columnas, todo en cantidades).
// Requiere el servidor corriendo (BASE_URL) y una base con `npm run seed`. Usa el mes en curso (reloj del servidor).
// Uso: BASE_URL=http://localhost:3100 CHROME=/ruta/a/chrome SHOTS=/tmp/shots node tests/e2e/run.mjs
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "/tmp/club95-shots";
const TODAY = process.env.TODAY ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const [TY, TM] = TODAY.split("-").map(Number);
const MES = `${MONTHS[TM - 1]} ${TY}`; // el mes en curso (la prueba funciona cualquier mes)
const PREV = TM === 1 ? `diciembre ${TY - 1}` : `${MONTHS[TM - 2]} ${TY}`;
const DIM = new Date(Date.UTC(TY, TM, 0)).getUTCDate();
const YESTERDAY = new Date(Date.parse(TODAY + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
const page = await ctx.newPage();
page.setDefaultTimeout(8000);
let step = 0;
const shot = (name) => page.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, "0")}-${name}.png`, fullPage: false });
const check = (cond, msg) => { if (!cond) throw new Error("FALLÓ: " + msg); console.log("ok  -", msg); };
const openMenu = async () => { const d = page.locator("details.usermenu"); if (!(await d.evaluate((e) => e.open))) await d.locator("summary").click(); };
const login = async (user, pin) => {
  await page.goto(BASE + "/login");
  await page.fill('input[name="username"]', user);
  await page.fill('input[name="pin"]', pin);
  await page.click('button[type="submit"]');
};
const cell = (id, date = TODAY) => page.locator(`input[data-cell="${id}|${date}"]`);
const calc = (key, date = TODAY) => page.locator(`td[data-calc="${key}|${date}"]`);
const type = async (id, value, date = TODAY) => {
  const c = cell(id, date);
  await c.fill(String(value));
  await c.press("Enter");
  await page.waitForLoadState("networkidle");
};
const calcIs = async (key, expected, date = TODAY) => {
  await page.waitForFunction(([k, d, e]) => document.querySelector(`td[data-calc="${k}|${d}"]`)?.textContent?.trim() === e, [key, date, expected]);
  check(true, `${key} = ${expected}`);
};

// 1. Sin sesión → login
await page.goto(BASE + "/");
check(page.url().endsWith("/login"), "sin sesión redirige al login");

// 2. Barbero entra a la planilla del mes
await login("lucio", "4444");
await page.waitForURL(BASE + "/");
await page.getByRole("heading", { name: new RegExp(`${MES}`, "i") }).waitFor();
check((await page.locator("table.grid thead th.day").count()) === DIM, `una columna por día del mes (${DIM})`);
await shot("planilla-vacia");

// 3. Solo cantidades: servicios, socios, bebida y cera
await type("Lucio|CORTE", 3);
await type("Lucio|CORTE_BARBA", 1);
await type("Lucio|SOCIO", 2);
await type("P|Coca-Cola", 1);
await type("P|Cera 1", 1);
await calcIs("c-ing", "108.700");       // 3×20.000 + 22.000 + 1.700 + 25.000
await calcIs("c-mo", "42.000");         // 3×10.200 + 11.400
await calcIs("c-debe", "66.700");       // ingresos − mano de obra
await calcIs("c-ganancia", "40.517");   // parte del local + margen bebida + margen cera
check((await cell("Lucio|CORTE").inputValue()) === "3", "la cantidad queda guardada en la celda");
await shot("planilla-con-cantidades");

// 3b. Sin señal: el cambio queda en el celular (marcado como pendiente) y se manda solo al volver la conexión
await ctx.setOffline(true);
await cell("Lucio|BARBA_CEJAS").fill("2");
await cell("Lucio|BARBA_CEJAS").press("Enter");
await page.getByText("1 cambio sin enviar").waitFor();
check((await cell("Lucio|BARBA_CEJAS").inputValue()) === "2" && ((await cell("Lucio|BARBA_CEJAS").getAttribute("class")) ?? "").includes("pending"), "sin señal: el número queda en la celda marcado como pendiente");
await shot("sin-senal");
await ctx.setOffline(false);
await page.locator("[data-offline-banner]").waitFor({ state: "detached", timeout: 20000 });
await page.waitForFunction(([k, d, e]) => document.querySelector(`td[data-calc="${k}|${d}"]`)?.textContent?.trim() === e, ["c-ing", TODAY, "138.700"], { timeout: 15000 });
check(true, "al volver la señal el cambio se envía solo (ingresos 108.700 → 138.700)");
await type("Lucio|BARBA_CEJAS", 0);
await calcIs("c-ing", "108.700");

// 4. Cada uno carga lo suyo, y solo hoy
check((await page.locator('input[data-cell^="Jere|"]').count()) === 0, "un barbero no puede editar las filas de otro");
check((await page.locator(`input[data-cell$="|${YESTERDAY}"]`).count()) === 0, "un barbero no puede editar días pasados");

// 5. Dinero ingresado: con diferencia pide nota
await type("A|Efectivo", 12000);
await type("A|Brubank", 90000);
await calcIs("a-dif", "-6.700");
await page.getByRole("button", { name: `Día ${Number(TODAY.slice(8))}`, exact: true }).click();
await page.getByText(/Nota obligatoria/).first().waitFor();
check(await page.getByRole("button", { name: /Cerrar el día/ }).isDisabled(), "con diferencia no se puede cerrar sin nota");
const quickClose = page.getByRole("region", { name: "Carga rápida del día" });
check((await quickClose.locator("[data-quickdiff]").innerText()).includes("faltan"), "en el celular, Cerrar la caja muestra que faltan $ 6.700");
await quickClose.locator(".qclose").scrollIntoViewIfNeeded();
await shot("cerrar-caja-celular");
await shot("diferencia-de-caja");

// 6. Se corrige desde el celular (completa la planilla) y se cierra
const brubankQuick = quickClose.locator(`input[data-quickmoney="A|Brubank|${TODAY}"]`);
await brubankQuick.fill("96700");
await brubankQuick.press("Enter");
await calcIs("a-dif", "✓");
check((await quickClose.locator("[data-quickdiff]").innerText()).includes("cierra"), "al cargar el monto en Cerrar la caja se completa la planilla y la caja cierra");
await type("A|CAMBIO", 5000);
await page.getByRole("button", { name: /Cerrar el día/ }).click();
await page.getByText("Cerrado ✓").first().waitFor();
check((await cell("Lucio|CORTE").count()) === 0, "con el día cerrado las celdas ya no se editan");
await shot("dia-cerrado");

// 7. Admin: efectivo acumulado, edita un día pasado y reabre
await openMenu();
await page.getByRole("button", { name: "Salir" }).click();
await page.waitForURL(/login/);
await login("ale", "2222");
const adminEfectivo = async () => {
  await page.getByRole("link", { name: "Más", exact: true }).click();
  await page.getByRole("link", { name: /^Efectivo/ }).click();
  await page.getByText("Efectivo acumulado en la caja").waitFor();
};
await adminEfectivo();
check(/Efectivo acumulado en la caja\s*\$ 12\.000/.test(await page.locator("body").innerText()), "el efectivo del cierre quedó en la fila acumulada ($ 12.000)");
await page.getByRole("link", { name: "Planilla" }).click();
await page.getByRole("heading", { name: new RegExp(`${MES}`, "i") }).waitFor();
await type("Jere|CORTE", 4, YESTERDAY);
await calcIs("c-ing", "80.000", YESTERDAY);
await calcIs("c-mo", "44.400", YESTERDAY); // 4 × (20.000 − 1.500) × 60%
check(true, "el admin puede cargar un día pasado");

await page.getByRole("button", { name: `Día ${Number(TODAY.slice(8))}`, exact: true }).click();
await page.getByLabel(/Motivo de la reapertura/).fill("Faltó cargar un corte");
await page.getByRole("button", { name: "Reabrir caja" }).click();
await cell("Lucio|CORTE").waitFor();
check(true, "el admin reabre el día con motivo y vuelve a ser editable");
await adminEfectivo();
check(/Efectivo acumulado en la caja\s*\$ 0/.test(await page.locator("body").innerText()), "al reabrir, el efectivo sale de la fila acumulada");

// 8. Navegación entre meses y alertas
await page.getByRole("link", { name: "Planilla" }).click();
await page.getByRole("link", { name: "Mes anterior" }).click();
await page.getByRole("heading", { name: new RegExp(PREV, "i") }).waitFor();
check(true, "se puede navegar al mes anterior");
await page.getByRole("link", { name: /Alertas/ }).click();
await page.getByRole("heading", { name: "Alertas" }).waitFor();
await shot("alertas");

page.on("dialog", (d) => d.accept());

// 9a. Socios (admin): alta, asistencia, cobro y ajuste
await page.getByRole("link", { name: "Socios" }).click();
await page.getByRole("heading", { name: new RegExp(`Socios · ${MES}`, "i") }).waitFor();
// Alta en la planilla: la primera fila es para el socio nuevo y Enter guarda
await page.evaluate(() => { const d = document.querySelector("details.newmember"); if (d) d.open = true; });
await page.getByLabel("Nombre del socio nuevo").fill("Matías Arrue");
await page.getByLabel("Plan del socio nuevo").selectOption("BLACK");
await page.getByLabel("Tipo del socio nuevo").selectOption("CORTE_BARBA");
await page.getByLabel("Barbero del socio nuevo").selectOption({ label: "Jere" });
await page.getByLabel("Precio por sesión del socio nuevo").fill("16500");
await page.getByLabel("Precio por sesión del socio nuevo").press("Enter");
await page.getByText("Socio Matías Arrue agregado.").first().waitFor();
check((await page.getByLabel("Nombre del socio nuevo").inputValue()) === "", "en Socios se da de alta desde '+ Agregar socio' y Enter");
await page.getByRole("link", { name: "Asistencia", exact: true }).click();
await page.waitForFunction(() => !!document.querySelector("table.grid .att, table.grid button.att"));
const att = (date) => page.locator(`button[data-att="Matías Arrue|${date}"]`);
await att(TODAY).click();
await page.waitForFunction(([d]) => document.querySelector(`button[data-att="Matías Arrue|${d}"]`)?.getAttribute("aria-pressed") === "true", [TODAY]);
await att(YESTERDAY).click();
await page.waitForFunction(([d]) => document.querySelector(`button[data-att="Matías Arrue|${d}"]`)?.getAttribute("aria-pressed") === "true", [YESTERDAY]);
check(true, "el admin marca la asistencia de hoy y de un día pasado");
await page.waitForFunction(() => /33\.000/.test(document.querySelector("table.grid")?.textContent ?? ""));
check(true, "2 visitas × $ 16.500 = $ 33.000 a cobrar");
await page.getByRole("link", { name: "Matías Arrue", exact: true }).click();
await page.getByRole("region", { name: /Cuenta de Matías Arrue/ }).waitFor();
const panel = page.getByRole("region", { name: /Cuenta de Matías Arrue/ });
await panel.getByLabel(/^Monto \(\$\)/).first().fill("20000");
await panel.getByRole("button", { name: "Registrar cobro" }).click();
await panel.getByText("Debe $ 13.000").waitFor();
check(true, "un cobro baja la deuda: debe $ 13.000");
await panel.locator("summary", { hasText: "Ajuste manual" }).click();
await panel.getByLabel(/Monto \(\$; con −/).fill("-1000");
await panel.getByLabel(/Motivo \(obligatorio\)/).fill("Descuento por demora");
await panel.getByRole("button", { name: "Guardar ajuste" }).click();
await panel.getByText("Debe $ 12.000").waitFor();
check(true, "el ajuste manual con motivo se refleja en el saldo: debe $ 12.000");
await panel.getByRole("heading", { name: "Cuenta corriente mes a mes" }).waitFor();
check(/parcial/i.test(await panel.locator("table.cc").innerText()), "la cuenta corriente del socio muestra el mes como pago parcial");
await page.getByRole("link", { name: "Cerrar la ficha" }).click();
await page.getByRole("dialog").waitFor({ state: "detached" });
check(true, "la ficha del socio se abre encima de la tabla y se cierra con la cruz");
// La planilla de socios: una fila por socio, con sesiones, cobrado, diferencia y estado
await page.getByRole("link", { name: "Cuenta mensual" }).click();
await page.getByRole("region", { name: "Cuenta mensual de socios" }).waitFor();
const cuentaRow = page.locator("table.cuenta tr", { hasText: "Matías Arrue" });
check((await cuentaRow.getByLabel("Sesiones de Matías Arrue").inputValue()) === "2", "la cuenta mensual toma las 2 sesiones de la asistencia tildada");
check(/20\.000/.test(await cuentaRow.textContent()), "la fila del socio muestra lo cobrado");
await cuentaRow.getByLabel("Sesiones de Matías Arrue").fill("4");
await cuentaRow.getByLabel("Sesiones de Matías Arrue").blur();
await page.getByText("Sesiones guardadas.").waitFor();
await page.waitForFunction(() => /66\.000/.test(document.querySelector("table.cuenta")?.textContent ?? ""));
check(true, "cargar 4 sesiones a mano cobra 4 × $ 16.500 = $ 66.000");
await cuentaRow.getByLabel("Sesiones de Matías Arrue").fill("");
await cuentaRow.getByLabel("Sesiones de Matías Arrue").blur();
await page.waitForFunction(() => /33\.000/.test(document.querySelector("table.cuenta")?.textContent ?? "") && !/66\.000/.test(document.querySelector("table.cuenta")?.textContent ?? ""));
check(true, "borrar las sesiones vuelve a contar la asistencia tildada");
check(/Matías Arrue/.test(await page.locator("h2", { hasText: "quién debe" }).locator("xpath=following-sibling::div[1]").innerText()), "la lista de cuenta corriente muestra al socio con deuda");
await shot("socios");

// 9. Gastos (admin): gasto fijo vencido, foto de comprobante, filtro, borrado y otros ingresos
const jpegPath = join(tmpdir(), "comprobante.jpg");
writeFileSync(jpegPath, Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==", "base64"));
await page.getByRole("link", { name: "Gastos" }).click();
await page.getByRole("heading", { name: new RegExp(`Gastos · ${MES}`, "i") }).waitFor();
await page.locator("summary", { hasText: "Gastos fijos recurrentes" }).click();
const recForm = page.locator("details", { hasText: "Gastos fijos recurrentes" }).locator("form");
await recForm.locator("select").selectOption({ label: "ALQUILER" });
await recForm.getByLabel(/Día del mes/).fill("1");
await recForm.getByRole("button", { name: "Agregar gasto fijo" }).click();
await page.getByText("Gasto fijo guardado.").waitFor();
await page.getByRole("button", { name: /Cargar ⚠/ }).click();
const gt = page.locator("table.gtable");
const nConcept = gt.getByLabel("Concepto del gasto nuevo");
const nAmount = gt.getByLabel("Monto del gasto nuevo");
await page.waitForFunction(() => (document.querySelector('input[aria-label="Concepto del gasto nuevo"]'))?.value === "ALQUILER");
check(true, "cargar un gasto fijo vencido deja el concepto en la fila de carga de la tabla");
await nAmount.fill("793000");
await nAmount.press("Enter");
await page.getByText("Gasto cargado.").first().waitFor();
await page.getByText("Cargado ✓").waitFor();
await page.waitForFunction(() => /Total \(1\)\s*\$ 793\.000/.test(document.querySelector("table.gtable tfoot")?.textContent ?? ""));
check(true, "el gasto fijo queda cargado y suma al total del mes");
// Carga tipo planilla: fecha, concepto, monto, de dónde se pagó y detalle; Enter guarda
await nConcept.fill("limpieza");
await nAmount.fill("15000");
await gt.getByLabel("Con qué se pagó el gasto nuevo").selectOption({ label: "Brubank Juan" });
await gt.getByLabel("Detalle del gasto nuevo").fill("Productos de limpieza");
await gt.getByLabel("Detalle del gasto nuevo").press("Enter");
await gt.getByLabel("Concepto de LIMPIEZA").waitFor();
check((await gt.getByLabel("Con qué se pagó LIMPIEZA").locator("option:checked").innerText()).includes("Brubank Juan"), "en la tabla se carga fecha, concepto, monto y de dónde se pagó (Enter guarda)");
check((await nConcept.inputValue()) === "" && (await gt.getByLabel("Con qué se pagó el gasto nuevo").locator("option:checked").innerText()).includes("Brubank Juan"), "después de agregar, la fila queda lista con la misma cuenta");
await nConcept.fill("Cafe oficina");
await nAmount.fill("3000");
await nAmount.press("Enter");
await gt.getByLabel("Concepto de CAFE OFICINA").waitFor();
check(true, "un concepto que no existía se crea solo al cargarlo");
await gt.getByLabel("Monto de CAFE OFICINA").fill("3500");
await gt.getByLabel("Monto de CAFE OFICINA").press("Enter");
await page.getByText("Gasto actualizado.").first().waitFor();
await page.waitForFunction(() => (document.querySelector('input[aria-label="Monto de CAFE OFICINA"]'))?.value === "3.500");
check(true, "un gasto se corrige en la misma celda y se guarda al salir");
await page.setViewportSize({ width: 1280, height: 800 });
await gt.scrollIntoViewIfNeeded();
await shot("gastos-tabla-escritorio");
await page.setViewportSize({ width: 390, height: 844 });
await gt.scrollIntoViewIfNeeded();
await shot("gastos-tabla-celular");
// Con foto del comprobante: el formulario sigue disponible
await page.locator("summary", { hasText: "Cargar un gasto con foto del comprobante" }).click();
const form = page.locator("#nuevo-gasto");
await form.locator("select").selectOption({ label: "LIMPIEZA" });
await form.locator("summary", { hasText: "Más datos" }).click();
await form.getByLabel(/Monto/).fill("15000");
await form.getByLabel(/Descripción/).fill("Con comprobante");
await form.locator('input[type="file"]').setInputFiles(jpegPath);
await form.getByAltText("Vista previa del comprobante").waitFor();
check((await form.getByText("¿Con qué se pagó?").count()) > 0, "al cargar un gasto con foto también se elige con qué se pagó");
await form.getByRole("button", { name: /Brubank Juan/ }).click();
await form.locator("button.big").click();
await page.waitForFunction(() => document.querySelectorAll('input[aria-label="Concepto de LIMPIEZA"]').length === 2);
const receipt = page.getByRole("link", { name: "Ver comprobante" }).first();
const href = await receipt.getAttribute("href");
const resp = await page.request.get(BASE + href);
check(resp.status() === 200 && resp.headers()["content-type"] === "image/jpeg", "la foto del comprobante se guarda y se puede ver (solo con sesión de admin)");
await shot("gastos");
await page.getByLabel("Ver solo un concepto").selectOption({ label: "LIMPIEZA" });
await page.waitForURL(/concepto=/);
await gt.getByLabel("Concepto de LIMPIEZA").first().waitFor();
check((await gt.getByLabel("Concepto de ALQUILER").count()) === 0, "el filtro por concepto muestra solo ese concepto");
for (let i = 0; i < 2; i++) {
  await gt.getByRole("button", { name: "Borrar LIMPIEZA" }).first().click();
  await page.waitForFunction((n) => document.querySelectorAll('input[aria-label="Concepto de LIMPIEZA"]').length === n, 1 - i);
}
check(true, "borrar un gasto lo saca de la tabla");
await page.getByLabel("Ver solo un concepto").selectOption({ label: "Todos" });
await page.waitForURL((u) => !/concepto=/.test(u.toString()));
await gt.getByRole("button", { name: "Borrar CAFE OFICINA" }).click();
await gt.getByLabel("Concepto de CAFE OFICINA").waitFor({ state: "detached" });
// Resumen: estado de gastos por categoría y concepto, del mes y de los últimos 12 meses
await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Resumen" }).click();
await page.getByRole("heading", { name: new RegExp(`Resumen de gastos · ${MES}`, "i") }).waitFor();
await page.getByRole("table", { name: "Estado de gastos" }).waitFor();
const eerr = await page.getByRole("table", { name: "Estado de gastos" }).innerText();
check(/Gastos de estructura/i.test(eerr) && /ALQUILER/.test(eerr) && /TOTAL GASTOS[\s\S]*793\.000/.test(eerr), "el resumen muestra el estado de gastos: categorías, conceptos, subtotales y total");
await page.getByRole("link", { name: "Últimos 12 meses" }).click();
await page.waitForURL(/rango=anio/);
check(/Promedio/i.test(await page.getByRole("table", { name: "Estado de gastos" }).innerText()), "el resumen de 12 meses tiene una columna por mes, total y promedio");
await shot("gastos-resumen");
await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Gastos" }).click();
await page.locator("table.gtable").waitFor();
const extra = page.locator("h2", { hasText: "Otros ingresos" }).locator("xpath=following-sibling::div[1]");
await extra.getByLabel("Monto ($)").fill("120000");
await extra.getByRole("button", { name: "Agregar ingreso" }).click();
await page.getByText("Ingreso cargado.").waitFor();
await page.waitForFunction(() => /Total del mes\s*\$ 120\.000/.test(document.body.innerText));
check(true, "los otros ingresos (publicidad) se cargan por mes");

// 9b. Panel del dueño: cifras del mes, Excel y permisos
await page.getByRole("link", { name: "Panel", exact: true }).click();
await page.getByRole("heading", { name: new RegExp(`Panel · ${MES}`, "i") }).waitFor();
const stmt = (label) => page.locator("table.stmt tr", { hasText: label }).last().locator("td").last();
check((await stmt("Total ingresos").innerText()).trim() === "$ 341.700", "panel: total ingresos = servicios + socios + bebida + cera + publicidad");
check((await stmt("Total mano de obra").innerText()).trim() === "$ 104.400", "panel: mano de obra de servicios y de socios");
check((await stmt("Resultado final").innerText()).trim() === "−$ 590.883", "panel: resultado final del mes (con el alquiler cargado)");
await page.getByRole("heading", { name: "A mirar" }).waitFor();
check(await page.getByRole("tab", { name: /Resumen/ }).getAttribute("aria-selected") === "true", "panel: abre en la pestaña Resumen con las cifras y lo que hay que mirar");
for (const [tab, heading] of [["Caja y cuentas", "Cuentas bancarias"], ["Socios", "Quién debe"], ["Gastos", "Por categoría"], ["Barberos", "Ranking de barberos"]]) {
  await page.getByRole("tab", { name: new RegExp(tab) }).click();
  await page.getByRole("heading", { name: new RegExp(heading) }).first().waitFor();
}
check(true, "panel: cada tema tiene su pestaña (caja y cuentas, socios, gastos, barberos)");
await page.getByRole("tab", { name: /Tendencia/ }).click();
await page.getByText("Ingresos por mes").waitFor();
check((await page.locator(".hbars .bar:visible").count()) >= 1, "panel: el comparativo dibuja las barras de los meses");
await page.getByRole("tab", { name: /Resumen/ }).click();
const xl = await page.request.get(BASE + "/api/export?tipo=panel&mes=" + TODAY.slice(0, 7));
check(xl.status() === 200 && (xl.headers()["content-type"] ?? "").includes("spreadsheetml"), "panel: se descarga el Excel (solo con sesión de admin)");
const xl2 = await page.request.get(BASE + "/api/export?tipo=planilla&mes=" + TODAY.slice(0, 7));
check(xl2.status() === 200, "la planilla del mes también se exporta a Excel");
await shot("panel");

// 9c. Auditoría: quién hizo qué
await page.getByRole("link", { name: "Más", exact: true }).click();
await page.getByRole("link", { name: /^Auditoría/ }).click();
await page.getByRole("heading", { name: "Auditoría" }).waitFor();
await page.getByLabel("Qué").selectOption({ label: "Gasto" });
await page.getByRole("button", { name: "Filtrar" }).click();
await page.getByText(/Ale · Creó/).first().waitFor();
const auditText = await page.locator("ul.list").innerText();
check(auditText.includes("Gasto") && auditText.includes("Borró"), "la auditoría muestra quién creó y quién borró cada gasto");
check(!/scrypt|pinHash/i.test(await page.locator("body").innerText()), "la auditoría nunca muestra PIN ni hashes");

// 9c. Socios: plan Gold con el precio del plan y sesiones cargadas a mano
await page.getByRole("link", { name: "Socios" }).click();
await page.getByRole("heading", { name: new RegExp(`Socios · ${MES}`, "i") }).waitFor();
await page.evaluate(() => { const d = document.querySelector("details.newmember"); if (d) d.open = true; });
await page.getByLabel("Nombre del socio nuevo").fill("Tomás Gold");
await page.getByLabel("Plan del socio nuevo").selectOption("GOLD");
await page.getByLabel("Tipo del socio nuevo").selectOption("CORTE_BARBA");
await page.getByLabel("Barbero del socio nuevo").selectOption({ label: "Jere" });
await page.getByLabel("Nombre del socio nuevo").press("Enter");
await page.getByText("Socio Tomás Gold agregado.").first().waitFor();
const goldRow = page.locator("table.cuenta tr", { hasText: "Tomás Gold" });
await goldRow.getByLabel("Sesiones de Tomás Gold").fill("4");
await goldRow.getByLabel("Sesiones de Tomás Gold").blur();
await page.waitForFunction(() => /92\.000/.test(document.querySelector("table.cuenta")?.textContent ?? ""));
check(true, "plan Gold corte y barba: 4 sesiones × $ 23.000 = $ 92.000");
await shot("socios-cuenta");
await page.setViewportSize({ width: 1280, height: 800 });
await shot("socios-planilla-escritorio");
await page.setViewportSize({ width: 390, height: 844 });

// 9d. Cargar socios desde una planilla de Excel (vista previa, carga y repetición sin duplicar)
const { default: ExcelJS } = await import("exceljs");
const impWb = new ExcelJS.Workbook();
const impWs = impWb.addWorksheet(MES.toUpperCase());
impWs.addRow(["CLUB 95"]); impWs.addRow([]); impWs.addRow([]);
impWs.addRow(["#", "NOMBRE", "PLAN", "TIPO", "BARBERO", "SESIONES", "PRECIO/SES", "TOTAL MES $", "COBRADO $", "FECHA PAGO", "MES QUE CORRESPONDE"]);
impWs.addRow([1, "Importado Uno", "BLACK", "CORTE", "JERE", 4, 16250, 65000, null, null, "MES ACTUAL"]);
impWs.addRow([2, "Importado Dos", "GOLD", "CORTE Y BARBA", "JERE", 5, 23000, 115000, null, null, "MES ACTUAL"]);
impWs.addRow([3, "Sin Plan", null, null, "JERE", 4, null, null, null, null, "MES ACTUAL"]);
impWs.addRow(["TOTALES DEL MES"]);
const xlsxPath = join(tmpdir(), "socios-prueba.xlsx");
await impWb.xlsx.writeFile(xlsxPath);
await page.getByRole("link", { name: "Cargar los socios desde la planilla de Excel" }).click();
await page.getByRole("heading", { name: "Cargar socios desde Excel" }).waitFor();
await page.locator('input[type="file"]').setInputFiles(xlsxPath);
await page.getByRole("button", { name: "Leer la planilla" }).click();
await page.getByRole("heading", { name: "Qué se va a cargar" }).waitFor();
const preview = await page.locator("body").innerText();
check(/Socios nuevos\s*2/.test(preview) && /Sesiones\s*9/.test(preview), "la vista previa cuenta 2 socios nuevos y 9 sesiones");
check(/Sin Plan/.test(preview) && /falta el plan/.test(preview), "la fila sin plan ni tipo se avisa y no se carga");
check((await page.getByRole("link", { name: "Importado Uno" }).count()) === 0, "la vista previa no guardó nada todavía");
await page.getByRole("button", { name: /Cargar 2 socios/ }).click();
await page.getByText(/Listo: 2 socios nuevos/).first().waitFor();
check(true, "se cargan los socios nuevos con sus sesiones");
await page.getByRole("link", { name: "Ver los socios" }).click();
await page.getByRole("heading", { name: new RegExp(`Socios · ${MES}`, "i") }).waitFor();
const impRow = page.locator("table.cuenta tr", { hasText: "Importado Dos" });
await impRow.waitFor();
check(/115\.000/.test(await impRow.innerText()), "Gold corte y barba: 5 sesiones × $ 23.000 = $ 115.000 en la planilla mensual");
await page.getByRole("link", { name: "Cargar los socios desde la planilla de Excel" }).click();
await page.locator('input[type="file"]').setInputFiles(xlsxPath);
await page.getByRole("button", { name: "Leer la planilla" }).click();
await page.getByRole("heading", { name: "Qué se va a cargar" }).waitFor();
check(/Socios nuevos\s*0/.test(await page.locator("body").innerText()), "repetir la carga no duplica socios");
await page.getByRole("link", { name: "Volver a Socios" }).click();

// 9d2. Gestión simple de socios: buscar, filtrar y cobrar en dos toques
await page.getByRole("region", { name: "Cuenta mensual de socios" }).waitFor();
await page.getByLabel("Buscar socio").fill("importado");
await page.waitForFunction(() => !/Matías Arrue/.test(document.querySelector("table.cuenta")?.textContent ?? "") && /Importado Uno/.test(document.querySelector("table.cuenta")?.textContent ?? ""));
check(true, "el buscador deja solo a los socios que coinciden");
await page.getByRole("button", { name: /^Deben/ }).click();
check(/Importado Uno/.test(await page.locator("table.cuenta").innerText()), "el filtro 'Deben' muestra al socio con deuda");
const cobroUno = page.getByLabel("Cobrar a Importado Uno");
check((await cobroUno.getAttribute("placeholder")) === "65.000", "la celda de cobro sugiere lo que falta pagar ($ 65.000)");
await cobroUno.fill("65000");
check(/va a: /.test(await page.locator("table.cuenta tr", { hasText: "Importado Uno" }).innerText()), "antes de cobrar se ve a qué meses va el cobro");
await cobroUno.press("Enter");
await page.getByText(/Cobro registrado/).first().waitFor();
await page.waitForFunction(() => /Importado Uno/.test(document.querySelector("table.cuenta")?.textContent ?? "") === false);
check(true, "se cobra en la misma fila (monto y Enter) y el socio sale de 'Deben'");
await page.getByLabel("Buscar socio").fill("");
await page.getByRole("button", { name: /^Todos/ }).click();

// 9d3. Asistente: se escribe lo que pasó; sin clave de Claude configurada avisa qué falta (y no carga nada)
await page.getByRole("link", { name: "Abrir el asistente para cargar escribiendo" }).click();
await page.getByRole("heading", { name: "Asistente" }).waitFor();
await page.getByLabel("Mensaje para el asistente").fill("pagué la luz 45.000 con efectivo y vendí 2 pomadas");
await page.getByLabel("Mensaje para el asistente").press("Enter");
await page.getByText(/Gasto LUZ \$\s?45\.000/).first().waitFor();
check(true, "sin IA, el asistente entiende un gasto (concepto, monto y cuenta) escrito como chat");
await page.getByRole("group", { name: "Opciones" }).last().getByRole("button", { name: "Cera 1" }).click();
const ventaLinea = page.locator(".proposal", { hasText: "Venta de 2 Cera 1" });
await ventaLinea.waitFor();
check(true, "con varias ceras pregunta cuál y con un toque arma la venta de 2 Cera 1");
await page.locator(".proposal", { hasText: "Gasto LUZ" }).getByRole("button", { name: "Cargar" }).click();
await page.locator(".proposal", { hasText: "Gasto LUZ" }).getByText("Cargado ✓").waitFor();
check(true, "al tocar Cargar el gasto se guarda");
await ventaLinea.getByRole("button", { name: "Descartar" }).click();
check(await ventaLinea.getByText("Descartado").count() === 1, "una propuesta se puede descartar sin cargar");
await shot("asistente");
await page.getByRole("link", { name: "Socios" }).click();
await page.getByRole("region", { name: "Cuenta mensual de socios" }).waitFor();

// 9e. Efectivo y cuentas de socios: efectivo a rendir, bebida y ganancia (aparte del día a día)
await page.getByRole("link", { name: "Efectivo y cuentas" }).click();
await page.getByRole("region", { name: "Efectivo a rendir" }).waitFor();
const bebida = page.getByRole("region", { name: "Cuenta de bebida" });
check(/22\.500/.test(await bebida.innerText()), "la cuenta de bebida junta $ 1.500 por cada sesión de Jere (15 sesiones = $ 22.500)");
await bebida.locator("summary", { hasText: "Ajuste manual" }).click();
await bebida.getByLabel("Monto ($; con − para restar)").fill("10000");
await bebida.getByLabel(/Motivo \(obligatorio\)/).fill("Saldo inicial");
await bebida.getByRole("button", { name: "Guardar ajuste" }).click();
await bebida.getByText("32.500").first().waitFor();
check(true, "un ajuste con motivo (saldo inicial) suma a la cuenta de bebida: $ 32.500");
await bebida.locator("summary", { hasText: "Registrar una compra de bebida" }).click();
await bebida.getByLabel("Monto ($)", { exact: true }).fill("2500");
await bebida.getByRole("button", { name: "Registrar una compra de bebida" }).click();
await bebida.getByText("30.000").first().waitFor();
check(true, "una compra de bebida baja la cuenta: $ 30.000");
check(/Ganancia de Lucio/.test(await page.locator("body").innerText()), "hay una cuenta de ganancia de Lucio");
await shot("socios-cuentas");

// 9f. Cuentas bancarias: por dónde entra la plata (Juan, Jere y Ale)
await page.getByRole("link", { name: "Más", exact: true }).click();
await page.getByRole("link", { name: /Cuentas bancarias/ }).click();
await page.getByRole("heading", { name: new RegExp(`Cuentas · ${MES}`, "i") }).waitFor();
for (const who of ["Juan", "Jere", "Ale"]) await page.getByRole("region", { name: `Cuenta de ${who}` }).waitFor();
check(/Socios que pagaron por transferencia/.test(await page.getByRole("region", { name: "Cuenta de Juan" }).innerText()), "la cuenta de Juan junta los socios que pagan por transferencia, las bebidas y las ceras");
check(/Cortes de Jere/.test(await page.getByRole("region", { name: "Cuenta de Jere" }).innerText()), "la cuenta de Jere junta sus cortes");
const aleCard = await page.getByRole("region", { name: "Cuenta de Ale" }).innerText();
check(/Cortes de Lucio/.test(aleCard) && /Cortes de Ale/.test(aleCard) && /Pago a Lucio/.test(aleCard) && /Retiro de Ale/.test(aleCard), "la cuenta de Ale junta los cortes de Lucio y de Ale; de ahí sale el 60 % de Lucio y el retiro de Ale");
await shot("cuentas-bancarias");

// 9g. A pagar a los barberos: lo que les corresponde, lo ya cobrado y el registro de pagos
await page.getByRole("link", { name: "Más", exact: true }).click();
await page.getByRole("link", { name: /A pagar a los barberos/ }).click();
await page.getByRole("heading", { name: new RegExp(`A pagar · ${MES}`, "i") }).waitFor();
await page.getByRole("region", { name: "Total a pagar a los barberos" }).waitFor();
const lucioPay = page.getByRole("region", { name: "Barbero Lucio" });
check(/Cortes de la planilla/.test(await lucioPay.innerText()) && /falta pagarle/i.test(await lucioPay.innerText()), "Lucio: se ve lo que le corresponde y lo que falta pagarle");
check(/retira de su cuenta/i.test(await page.getByRole("region", { name: "Barbero Ale" }).innerText()), "Ale retira su parte de su cuenta: no suma a lo que hay que pagar");
await lucioPay.getByLabel("Monto ($)").fill("1000");
await lucioPay.getByRole("button", { name: "Registrar pago" }).click();
await page.getByText("Pago registrado.").first().waitFor();
await page.getByRole("heading", { name: "Pagos y devoluciones de este mes" }).waitFor();
await page.waitForFunction(() => /Lucio/.test([...document.querySelectorAll("ul.list.card")].pop()?.textContent ?? ""));
check(true, "el pago a Lucio queda registrado y baja lo que falta");
await shot("a-pagar-barberos");
// Cobros de socios: ver todos los del mes y corregirlos / moverlos de mes.
await page.goto(BASE + "/socios?vista=cobros");
await page.getByRole("heading", { name: new RegExp(`Cobros · ${MES}`, "i") }).waitFor();
const cobrosTxt = await page.locator("body").innerText();
check(/cobros\s*\d+/i.test(cobrosTxt), "la pantalla Cobros lista los cobros de socios del mes");
const firstPick = page.getByRole("checkbox").first();
if (await firstPick.count()) {
  await firstPick.check();
  const bar = page.getByRole("region", { name: "Cobros elegidos" });
  await bar.getByRole("button", { name: "Mover a ese mes" }).waitFor();
  check(true, "al elegir cobros aparece la barra para moverlos de mes");
}
// Saldo inicial editable: se puede arrancar el mes en cero.
await page.goto(BASE + "/barberos");
await page.getByRole("heading", { name: new RegExp(`A pagar · ${MES}`, "i") }).waitFor();
await lucioPay.getByText(/Editar el saldo de arranque/).click();
await lucioPay.getByLabel(/Saldo con el que arranca/).fill("0");
await lucioPay.getByRole("button", { name: "Guardar saldo inicial" }).click();
await page.getByText("Saldo inicial guardado.").first().waitFor();
check(true, "el saldo de arranque de la cuenta corriente se puede editar (arrancar en cero)");
// Con datos (el mayor es una tabla ancha) la página no debe desbordar ni en celular ni en computadora.
const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
check(await noHScroll(), "A pagar a los barberos no desborda en celular");
await page.setViewportSize({ width: 1280, height: 800 });
await page.reload();
await page.getByRole("heading", { name: new RegExp(`A pagar · ${MES}`, "i") }).waitFor();
check(await noHScroll(), "A pagar a los barberos no desborda en computadora (las tarjetas respetan el ancho)");
const cards = await page.locator("section.card[aria-label^='Barbero']").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
check(cards.every((r) => r <= 1281), "las tarjetas de barberos caben en la pantalla");
await page.setViewportSize({ width: 390, height: 844 });

// 9h. Eliminar socios (por ejemplo, los importados de más): elegir varios y borrarlos con motivo
await page.getByRole("link", { name: "Socios", exact: true }).click();
await page.getByRole("region", { name: "Cuenta mensual de socios" }).waitFor();
await page.getByLabel("Buscar socio").fill("importado");
await page.getByRole("button", { name: "Seleccionar para eliminar" }).click();
await page.getByRole("button", { name: /^Elegir los \d+ que se ven/ }).click();
const selbar = page.getByRole("region", { name: "Socios elegidos" });
await selbar.waitFor();
check(/2 socios elegidos/.test(await selbar.innerText()), "se eligen los 2 socios importados para eliminar");
check(await selbar.getByRole("button", { name: "Eliminar elegidos" }).isDisabled(), "no deja eliminar sin motivo");
await selbar.getByLabel("Motivo de la eliminación").fill("Importados de prueba");
await selbar.getByRole("button", { name: "Eliminar elegidos" }).click();
await page.getByText("2 socios eliminados.").first().waitFor();
await page.getByLabel("Buscar socio").fill("importado");
await page.waitForFunction(() => /Ningún socio coincide/.test(document.querySelector("table.cuenta")?.textContent ?? ""));
check(true, "los socios eliminados desaparecen de la lista");
await page.getByLabel("Buscar socio").fill("");

// 10. Configuración (admin): resetear PIN, ajustar stock, cambiar el propio PIN
await page.getByRole("link", { name: "Más", exact: true }).click();
await page.getByRole("link", { name: /Configuración/ }).click();
await page.getByRole("heading", { name: "Configuración" }).waitFor();
const jereRow = page.locator("li", { hasText: "Jere" }).filter({ has: page.getByRole("button", { name: "Resetear PIN" }) }).first();
await jereRow.getByRole("button", { name: "Resetear PIN" }).click();
await page.getByText("Nuevo PIN de Jere").waitFor();
const newPin = (await page.locator(".alert.WARN .diff").first().innerText()).trim();
check(/^\d{4}$/.test(newPin), "el reseteo muestra un PIN nuevo de 4 dígitos una sola vez");
await page.getByRole("button", { name: "Ya lo anoté" }).click();
await page.getByRole("button", { name: "Crear usuario Caja" }).click();
await page.getByText(/Usuario "caja" creado/).waitFor();
const cajaPin = (await page.locator(".alert.WARN .diff").first().innerText()).trim();
check(/^\d{4}$/.test(cajaPin), "el admin crea el usuario Caja (tablet) y ve su PIN una vez");
await page.getByRole("button", { name: "Ya lo anoté" }).click();
await shot("config-pin-nuevo");
// Precios: un solo lugar (desde el Panel) con servicios, planes de socios y productos
await page.getByRole("link", { name: "Panel", exact: true }).click();
await page.getByRole("link", { name: /Precios \(servicios, socios y productos\)/ }).click();
await page.getByRole("heading", { name: "Precios", exact: true }).waitFor();
check((await page.getByRole("table", { name: "Precios de los planes de socios" }).innerText()).includes("16.250"), "la pantalla de precios muestra los precios de los planes de socios");
await page.getByLabel("Precio nuevo Gold Corte y barba").fill("25000");
await page.getByLabel("Precio nuevo Gold Corte y barba").press("Enter");
await page.getByText(/Precio actualizado\. 1 socio del plan/).first().waitFor();
check(true, "cambiar el precio de un plan lo aplica a los socios de ese plan desde la fecha elegida");
const cocaRow = page.locator("li", { hasText: "Coca-Cola" }).first();
await cocaRow.locator("summary").click();
await cocaRow.locator('input[placeholder="Cantidad"]').fill("24");
await cocaRow.getByLabel(/Motivo/).fill("Conteo inicial");
await cocaRow.getByRole("button", { name: "Ajustar stock" }).click();
await page.getByText(/Stock: -?\d+ → 24/).waitFor();
check(true, "se ajusta el stock con motivo");
await openMenu();
await page.getByRole("link", { name: "Mi PIN" }).click();
await page.getByLabel("PIN actual").fill("2222");
await page.getByLabel("PIN nuevo (4 a 8 números)").fill("7391");
await page.getByLabel("Repetí el PIN nuevo").fill("7391");
await page.getByRole("button", { name: "Cambiar mi PIN" }).click();
await page.getByText("PIN actualizado.").waitFor();
await openMenu();
await page.getByRole("button", { name: "Salir" }).click();
await page.waitForURL(/login/);
await login("ale", "2222");
await page.getByText("Usuario o PIN incorrecto.").waitFor();
await login("ale", "7391");
await page.waitForURL(BASE + "/");
check(true, "el PIN viejo deja de servir y el nuevo entra");
await openMenu();
await page.getByRole("button", { name: "Salir" }).click();
await page.waitForURL(/login/);
await login("jere", newPin);
await page.waitForURL(BASE + "/");
check(true, "el barbero entra con el PIN que le generó el admin");
// Carga rápida del celular: botones − / + del día, primero el bloque del barbero
const quick = page.getByRole("region", { name: "Carga rápida del día" });
await quick.waitFor();
const before = Number(await quick.locator(`[data-quick="Jere|BARBA_CEJAS|${TODAY}"]`).innerText());
const effCell = () => page.locator(`input[data-cell="A|Efectivo|${TODAY}"]`).inputValue().then((v) => Number(v || 0));
const effBefore = await effCell();
await quick.getByRole("button", { name: "Sumar Barba y cejas de Jere" }).click();
await quick.getByRole("group", { name: "Cómo pagó Barba y cejas" }).getByRole("button", { name: "Efectivo" }).click();
await page.waitForFunction(([d, n]) => document.querySelector(`input[data-cell="Jere|BARBA_CEJAS|${d}"]`)?.value === String(n), [TODAY, before + 1], { timeout: 10000 });
await page.waitForFunction(([d, e]) => Number(document.querySelector(`input[data-cell="A|Efectivo|${d}"]`)?.value || 0) > e, [TODAY, effBefore], { timeout: 10000 });
check(true, "al tocar + y elegir Efectivo se suma el servicio y su precio en Efectivo del cierre");
check(await quick.locator("#cerrar-caja").isVisible(), "después de cobrar, 'Cerrar la caja' sigue a la vista (no se pliega)");
const ceras = quick.locator("details.qgroup", { hasText: "Ceras, polvo y aceite" });
await ceras.locator("summary").click();
await page.reload();
await page.getByRole("region", { name: "Carga rápida del día" }).waitFor();
check(await page.locator("details.qgroup", { hasText: "Ceras, polvo y aceite" }).evaluate((d) => d.open), "una sección abierta sigue abierta al recargar");
await page.locator("details.qgroup", { hasText: "Ceras, polvo y aceite" }).locator("summary").click();
await quick.getByRole("button", { name: "Sumar Barba y cejas de Jere" }).click();
await quick.getByRole("group", { name: "Cómo pagó Barba y cejas" }).getByRole("button", { name: "Sin cobro" }).click();
await page.waitForFunction(([d, n]) => document.querySelector(`input[data-cell="Jere|BARBA_CEJAS|${d}"]`)?.value === String(n), [TODAY, before + 2], { timeout: 10000 });
check(true, "'Sin cobro' suma el servicio sin tocar la caja");
await quick.getByRole("button", { name: "Restar Barba y cejas de Jere" }).click();
await page.waitForFunction(([d, n]) => document.querySelector(`input[data-cell="Jere|BARBA_CEJAS|${d}"]`)?.value === String(n), [TODAY, before + 1], { timeout: 10000 });
await quick.getByRole("button", { name: "Restar Barba y cejas de Jere" }).click();
await page.waitForFunction(([d, n, e]) => Number(document.querySelector(`input[data-cell="Jere|BARBA_CEJAS|${d}"]`)?.value || 0) === n && Number(document.querySelector(`input[data-cell="A|Efectivo|${d}"]`)?.value || 0) === e, [TODAY, before, effBefore], { timeout: 10000 });
check(true, "con − se descuenta el servicio y, si se había cobrado, también la plata de esa cuenta");
await quick.getByRole("button", { name: "Sumar Barba y cejas de Jere" }).click();
await quick.getByRole("group", { name: "Cómo pagó Barba y cejas" }).getByRole("button", { name: "Sin cobro" }).click();
await page.waitForFunction(([d, n]) => document.querySelector(`input[data-cell="Jere|BARBA_CEJAS|${d}"]`)?.value === String(n), [TODAY, before + 1], { timeout: 10000 });
await page.reload();
await page.waitForFunction(([d, n]) => document.querySelector(`[data-quick="Jere|BARBA_CEJAS|${d}"]`)?.textContent === String(n), [TODAY, before + 1]);
check(true, "lo cargado con − / + sigue ahí al recargar");
// Socio que vino: se elige de la lista y queda la asistencia
const socioCell = () => page.locator(`input[data-cell="Jere|SOCIO|${TODAY}"]`).inputValue().then((v) => Number(v || 0));
const socBefore = await socioCell();
await quick.getByRole("button", { name: "Sumar Socios (membresía) de Jere" }).click();
const pick = quick.getByRole("group", { name: "Qué socio vino con Jere" });
await pick.getByLabel("Buscar socio").fill("tomas");
await shot("socio-elegir");
await pick.getByRole("button", { name: "Tomás Gold" }).click();
await quick.getByRole("button", { name: "Sacar la asistencia de Tomás Gold" }).waitFor();
await page.waitForFunction(([d, n]) => Number(document.querySelector(`input[data-cell="Jere|SOCIO|${d}"]`)?.value || 0) === n, [TODAY, socBefore + 1], { timeout: 10000 });
check(true, "al sumar un socio se elige quién vino: queda su asistencia y suma en la planilla");
await quick.getByRole("button", { name: "Sacar la asistencia de Tomás Gold" }).click();
await page.waitForFunction(([d, n]) => Number(document.querySelector(`input[data-cell="Jere|SOCIO|${d}"]`)?.value || 0) === n, [TODAY, socBefore], { timeout: 10000 });
check(await quick.getByRole("button", { name: "Sacar la asistencia de Tomás Gold" }).count() === 0, "con ✕ se saca la asistencia y baja la planilla");
check(!(await quick.getByRole("button", { name: /Sumar Corte de Lucio/ }).count()), "el barbero no ve botones para cargarle a otro barbero");

// 10b. Un barbero no entra al panel ni a las exportaciones
await page.goto(BASE + "/panel");
check(page.url() === BASE + "/", "un barbero que abre /panel vuelve a la planilla");
check((await page.request.get(BASE + "/api/export?tipo=panel")).status() === 401, "un barbero no puede descargar el Excel del panel");
check((await page.request.get(BASE + "/api/comprobante/x")).status() === 401, "un barbero no puede ver comprobantes");

// 11. Socios vistos por un barbero: solo hoy, sin importes
await page.getByRole("link", { name: "Socios" }).click();
await page.getByRole("heading", { name: new RegExp(`Socios · ${MES}`, "i") }).waitFor();
check((await att(YESTERDAY).isDisabled()) && !(await att(TODAY).isDisabled()), "el barbero solo puede marcar la asistencia de hoy");
check(!(await page.locator("table.grid").innerText()).includes("A cobrar"), "el barbero no ve los importes de los socios");
await att(TODAY).click();
await page.waitForFunction(([d]) => document.querySelector(`button[data-att="Matías Arrue|${d}"]`)?.getAttribute("aria-pressed") === "false", [TODAY]);
await att(TODAY).click();
await page.waitForFunction(([d]) => document.querySelector(`button[data-att="Matías Arrue|${d}"]`)?.getAttribute("aria-pressed") === "true", [TODAY]);
check(true, "el barbero destilda y vuelve a tildar su propia asistencia");

// 12. Usuario Caja (tablet): carga lo de cualquier barbero hoy; no entra a gastos ni al panel
await openMenu();
await page.getByRole("button", { name: "Salir" }).click();
await page.waitForURL(/login/);
await login("caja", cajaPin);
await page.waitForURL(BASE + "/");
const navText = await page.locator("nav.tabs").innerText();
check(/Planilla/.test(navText) && /Gastos/.test(navText) && /Manual/.test(navText) && !/Panel|Socios|Efectivo|Resumen/.test(navText), "la Caja ve solo Planilla, Gastos (chat), Alertas y Manual");
const quickCaja = page.getByRole("region", { name: "Carga rápida del día" });
check((await quickCaja.getByRole("button", { name: "Sumar Corte de Lucio" }).count()) === 1 && (await quickCaja.getByRole("button", { name: "Sumar Corte de Jere" }).count()) === 1, "la Caja puede cargar a cualquier barbero");
await page.goto(BASE + "/gastos");
check(page.url() === BASE + "/", "la Caja que abre /gastos vuelve a la planilla");
await page.goto(BASE + "/efectivo");
check(page.url() === BASE + "/", "la Caja no entra a Efectivo");
await page.getByRole("link", { name: "Gastos" }).click();
await page.getByRole("heading", { name: "Asistente" }).waitFor();
await page.getByLabel("Mensaje para el asistente").fill("compré café 3.500 con efectivo");
await page.getByLabel("Mensaje para el asistente").press("Enter");
const cafe = page.locator(".proposal", { hasText: "Gasto CAFE" });
await cafe.getByRole("button", { name: "Cargar" }).click();
await cafe.getByText("Cargado ✓").waitFor();
check(true, "la Caja carga un gasto de hoy desde el chat");
await page.getByLabel("Mensaje para el asistente").fill("cobré a Tomás 66 mil");
await page.getByLabel("Mensaje para el asistente").press("Enter");
await page.getByText(/el chat es solo para gastos/).first().waitFor();
check(true, "desde la Caja el chat no carga cobros ni ventas (solo gastos)");

await browser.close();
console.log("\nTODO OK — capturas en " + SHOTS);
