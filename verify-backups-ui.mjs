import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(process.env.PW_DIR + "/");
const { chromium } = require("playwright-core");

const env = {};
for (const raw of fs.readFileSync(".env.server", "utf8").split(/\r?\n/)) {
  if (!raw || raw.trim().startsWith("#") || !raw.includes("=")) continue;
  const i = raw.indexOf("=");
  let v = raw.slice(i + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[raw.slice(0, i).trim()] = v;
}

const host = "picaderos-akoya-p5206-f-c015.tailf47365.ts.net";
const base = `https://${host}/pisos`;
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
let pass = 0;
let fail = 0;
function check(name, ok, extra = "") {
  console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : " :: " + extra));
  if (ok) pass += 1;
  else fail += 1;
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1200 },
  locale: "es-ES",
  timezoneId: "Europe/Madrid",
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));

async function expectText(text, timeout = 30000) {
  await page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout });
}

try {
  await page.goto(base + "/admin/login", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', env.ADMIN_EMAIL);
  await page.fill('input[name="password"]', env.ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/admin/dashboard", { timeout: 30000 });
  check("login por la interfaz", page.url().includes("/admin/dashboard"));

  await page.getByRole("link", { name: "Copias", exact: true }).click();
  await page.waitForSelector('[data-testid="backup-save"]', { timeout: 30000 });
  await expectText("Copias de seguridad");
  check("acceso a Copias desde la navegacion", page.url().includes("/admin/backups") && (await page.locator("#backups-title").isVisible()));

  const unauth = await page.evaluate(async () => {
    const res = await fetch("/pisos/api/admin/backups");
    return res.status;
  });
  check("API de backups protegida por sesion", unauth === 401, `status=${unauth}`);

  const hostValue = await page.inputValue('[data-testid="backup-host"]');
  const userValue = await page.inputValue('[data-testid="backup-user"]');
  const dirValue = await page.inputValue('[data-testid="backup-remote-dir"]');
  const retentionValue = await page.inputValue('[data-testid="backup-retention"]');
  const timeValue = await page.inputValue('[data-testid="backup-time"]');
  const passwordValue = await page.inputValue('[data-testid="backup-password"]');
  const passwordPlaceholder = await page.getAttribute('[data-testid="backup-password"]', "placeholder");
  check("configuracion remota cargada en el formulario", hostValue === "127.0.0.1" && userValue === "picaderos" && dirValue === "/home/picaderos/pisos-backups-test" && retentionValue === "1" && timeValue === "03:30", `${hostValue}|${userValue}|${dirValue}|${retentionValue}|${timeValue}`);
  check("la contrasena no se muestra en el formulario", passwordValue === "" && String(passwordPlaceholder).includes("Guardada"), `value=${passwordValue} placeholder=${passwordPlaceholder}`);
  check("lista de copias remotas visible", (await page.locator('[data-testid^="backup-restore-"]').count()) === 1);
  check("estado muestra destino remoto", (await page.locator("body").innerText()).includes("picaderos@127.0.0.1:/home/picaderos/pisos-backups-test"));

  await page.click('[data-testid="backup-test"]');
  await expectText("Conexión correcta con picaderos@127.0.0.1");
  check("probar conexion desde el panel", true);

  await page.fill('[data-testid="backup-retention"]', "0");
  await page.click('[data-testid="backup-save"]');
  await expectText("El número de copias a conservar debe estar entre 1 y 365.");
  check("validacion de retencion en el panel", true);

  await page.fill('[data-testid="backup-retention"]', "2");
  await page.click('[data-testid="backup-save"]');
  await expectText("Configuración guardada.");
  await expectText("Se conservan las últimas 2.");
  check("guardar configuracion desde el panel", true);

  await page.selectOption('[data-testid="backup-frequency"]', "weekly");
  await page.waitForSelector('[data-testid="backup-weekday"]');
  check("campo de dia de la semana al elegir semanal", true);
  await page.selectOption('[data-testid="backup-frequency"]', "monthly");
  await page.waitForSelector('[data-testid="backup-day"]');
  check("campo de dia del mes al elegir mensual", true);
  await page.selectOption('[data-testid="backup-frequency"]', "daily");
  check("frecuencia vuelve a diaria", (await page.locator('[data-testid="backup-weekday"]').count()) === 0 && (await page.locator('[data-testid="backup-day"]').count()) === 0);

  await page.click('[data-testid="backup-run"]');
  await page.waitForSelector('[data-testid="backup-status-running"]', { state: "visible", timeout: 20000 });
  check("el panel muestra el progreso de la copia", true);
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid^="backup-restore-"]').length === 2,
    null,
    { timeout: 180000 },
  );
  await page.waitForSelector('[data-testid="backup-status-running"]', { state: "detached", timeout: 180000 });
  await expectText("Copia completada:");
  check("copia manual desde el panel completada", true);
  await page.screenshot({ path: process.env.PW_SHOT_DIR + "/backups-panel.png", fullPage: true });

  const firstRestore = page.locator('[data-testid^="backup-restore-"]').first();
  const restoreTestId = await firstRestore.getAttribute("data-testid");
  const targetName = String(restoreTestId).replace("backup-restore-", "");
  check("la copia nueva aparece primera en la lista", targetName > "room-rental-20261229-122315", targetName);
  console.log("copia a restaurar desde el panel:", targetName);

  page.once("dialog", (dialog) => dialog.accept());
  await firstRestore.click();
  check("confirmacion de restauracion aceptada", true);
  await expectText("Restauración de " + targetName + " iniciada", 20000);
  await page.waitForFunction(
    () => document.body.innerText.includes("restaurada correctamente"),
    null,
    { timeout: 240000 },
  );
  check("restauracion completada desde el panel", true);
  await expectText("Completada ·", 30000);
  check("listado de copias sigue disponible tras restaurar", (await page.locator('[data-testid^="backup-restore-"]').count()) >= 2);
  await page.screenshot({ path: process.env.PW_SHOT_DIR + "/backups-restored.png", fullPage: true });

  await page.fill('[data-testid="backup-host"]', "");
  await page.fill('[data-testid="backup-port"]', "22");
  await page.fill('[data-testid="backup-user"]', "");
  await page.fill('[data-testid="backup-password"]', "");
  await page.fill('[data-testid="backup-remote-dir"]', "");
  await page.fill('[data-testid="backup-retention"]', "30");
  await page.fill('[data-testid="backup-time"]', "03:30");
  await page.selectOption('[data-testid="backup-frequency"]', "daily");
  await page.click('[data-testid="backup-save"]');
  await expectText("Configuración guardada.");
  await expectText("/var/backups/room-rental (local)");
  await expectText("Se conservan las últimas 30.");
  const localHost = await page.inputValue('[data-testid="backup-host"]');
  const passwordPlaceholderAfter = await page.getAttribute('[data-testid="backup-password"]', "placeholder");
  check("vuelta a destino local desde el panel", localHost === "" && String(passwordPlaceholderAfter).includes("Contraseña SSH"), `${localHost} | ${passwordPlaceholderAfter}`);
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid^="backup-restore-"]').length === 2,
    null,
    { timeout: 60000 },
  );
  const localNames = await page.locator('[data-testid^="backup-restore-"]').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-testid")),
  );
  check("lista local tras cambiar el destino", localNames.length === 2 && localNames.every((name) => !String(name).includes("122315") && !String(name).includes("1224")), JSON.stringify(localNames));
  await page.screenshot({ path: process.env.PW_SHOT_DIR + "/backups-local-final.png", fullPage: true });

  check("sin errores de JavaScript en el navegador", pageErrors.length === 0, pageErrors.join(" | "));
} catch (error) {
  console.error("ERROR EN LA PRUEBA:", error);
  fail += 1;
  try {
    await page.screenshot({ path: process.env.PW_SHOT_DIR + "/backups-error.png", fullPage: true });
  } catch {}
} finally {
  await browser.close();
}

console.log(`RESULT ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
