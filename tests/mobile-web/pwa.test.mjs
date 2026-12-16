import { after, before, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { entorno } from './entorno.mjs';

let browser, entornoLocal, context, page;
before(async () => {
  entornoLocal = await entorno();
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
});
after(async () => { await browser?.close(); await entornoLocal?.close(); });
beforeEach(async () => {
  Object.assign(entornoLocal.config, { rechazar: false, demora: 0, segundos: 28800, rol: 'TRABAJADOR' });
  context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  page = await context.newPage();
  await page.goto(entornoLocal.site.origin);
});
afterEach(async () => { await context.close(); });
const button = name => page.getByRole('button', { name, exact: true });
async function ingresar(nombre = 'Rosa') {
  await page.getByLabel('Usuario o correo electrónico').fill(nombre.toLowerCase() + '@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('solo-demo');
  await button('Ingresar').click();
  await page.getByRole('heading', { name: 'Hola, ' + nombre }).waitFor();
}

test('Muestra texto, símbolo y conteo para los tres estados, permite filtrar y mueve el foco', async () => {
  await ingresar();
  for (const [estado, simbolo] of [['VENCIDO','✕'],['POR VENCER','⚠'],['VIGENTE','✓']]) {
    const estadoBoton = button(estado + ' 1');
    assert.ok((await estadoBoton.innerText()).includes(simbolo));
    assert.ok((await estadoBoton.boundingBox()).height >= 48);
  }
  await button('POR VENCER 1').click();
  await page.getByRole('heading', { name: 'Curso de seguridad' }).waitFor();
  assert.equal(await page.locator('li').count(), 1);
  assert.equal(await page.locator(':focus').innerText(), 'Mis documentos');
  assert.equal(await page.locator('body').innerText().then(t => t.includes('DNI-FICTICIO')), false);
});
test('Permite leer un aviso y conserva el estado al abrir la bandeja de nuevo', async () => {
  await ingresar();
  await button('Avisos').click();
  await button('Marcar como leído').click();
  await page.getByText('Aviso marcado como leído.').waitFor();
  await button('Inicio').click();
  await button('Avisos').click();
  await page.getByText('Leído', { exact: true }).waitFor();
});
test('Salir cancela una consulta anterior y separa las cuentas en el mismo dispositivo', async () => {
  await ingresar();
  entornoLocal.config.demora = 450;
  const pendiente = page.waitForRequest(req => req.url().endsWith('mobile/mi-estado'));
  await button('Documentos').click();
  await pendiente;
  await button('Salir').click();
  entornoLocal.config.demora = 0;
  await ingresar('Luis');
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal(await page.locator('h1').innerText(), 'Hola, Luis');
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0,0]);
  await page.reload();
  await button('Ingresar').waitFor();
  assert.equal(await page.locator('nav').isVisible(), false);
});
test('Vencimiento y 401 limpian la vista y explican cómo volver a ingresar', async () => {
  entornoLocal.config.segundos = 3;
  await ingresar();
  await page.getByText(/Tu sesión terminó/).waitFor();
  entornoLocal.config.segundos = 28800;
  await ingresar();
  entornoLocal.config.rechazar = true;
  await button('Avisos').click();
  await page.getByText(/Tu sesión terminó/).waitFor();
  assert.equal(await page.locator('nav').isVisible(), false);
});
test('Autocompletado y mostrar u ocultar contraseña conservan el valor', async () => {
  const clave = page.getByLabel('Contraseña', { exact: true });
  assert.equal(await clave.getAttribute('autocomplete'), 'current-password');
  assert.equal(await page.getByLabel('Usuario o correo electrónico').getAttribute('autocomplete'), 'username');
  await clave.fill('ejemplo');
  await button('Mostrar').click();
  assert.equal(await clave.getAttribute('type'), 'text');
  await button('Ocultar').click();
  assert.equal(await clave.inputValue(), 'ejemplo');
});
test('Offline abre solo la interfaz pública y elimina la información de la vista', async () => {
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ingresar();
  await context.setOffline(true);
  await page.getByRole('heading', { name: 'Sin conexión' }).waitFor();
  assert.ok(!(await page.locator('body').innerText()).includes('Rosa'));
  await page.reload();
  await button('Ingresar').waitFor();
  const urls = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    return (await cache.keys()).map(req => req.url);
  });
  assert.ok(urls.length > 5 && urls.every(url => url.startsWith(entornoLocal.site.origin + '/v-')));
});
test('Una actualización espera confirmación y al activarse elimina la caché anterior', async () => {
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ingresar();
  const anterior = await page.evaluate(() => caches.keys());
  const source = await mkdtemp(join(tmpdir(), 'pwa-version-'));
  try {
    await cp('src/mobile-web', source, { recursive: true, filter: file => !file.endsWith('/dist') });
    const estilos = join(source, 'public/estilos.css');
    await writeFile(estilos, (await readFile(estilos, 'utf8')) + '\n/* segunda versión */');
    execFileSync(process.execPath, [join(source, 'build.mjs'), entornoLocal.dir], {
      env: { ...process.env, MOBILE_API_BASE_URL: entornoLocal.api.origin },
    });
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await button('Actualizar ahora').waitFor();
    assert.equal(await page.locator('h1').innerText(), 'Hola, Rosa');
    await button('Actualizar ahora').click();
    await button('Ingresar').waitFor();
    const claves = await page.evaluate(() => caches.keys());
    assert.equal(claves.length, 1);
    assert.ok(!anterior.includes(claves[0]));
  } finally { await rm(source, { recursive: true, force: true }); }
});

test('Una cuenta de personal administrativo permanece en ingreso y no pide datos móviles', async () => {
  entornoLocal.config.rol = 'RRHH';
  const rutas = [];
  page.on('request', req => { if (req.url().includes('/mobile/')) rutas.push(req.url()); });
  await page.getByLabel('Usuario o correo electrónico').fill('rosa@example.test');
  await page.locator('#clave').fill('solo-demo');
  await button('Ingresar').click();
  await page.getByText('Para ingresar, usa tu cuenta de trabajador.').waitFor();
  assert.deepEqual(rutas, []);
  assert.equal(await page.locator('nav').isVisible(), false);
});

test('Primera contraseña con código y acceso con un usuario asignado', async () => {
  await button('Primer acceso u olvidé mi contraseña').click();
  await page.getByLabel('Código de acceso').fill('codigo-local');
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('mi nueva clave');
  await page.getByLabel('Repite tu contraseña', { exact: true }).fill('otra contraseña');
  await button('Guardar contraseña').click();
  await page.getByText('Las contraseñas deben coincidir.').waitFor();
  await page.getByLabel('Repite tu contraseña', { exact: true }).fill('mi nueva clave');
  await button('Guardar contraseña').click();
  await page.getByText('Contraseña guardada. Ya puedes ingresar.').waitFor();
  await page.getByLabel('Usuario o correo electrónico').fill('trab-12345678ab');
  await page.getByLabel('Contraseña', { exact: true }).fill('mi nueva clave');
  await button('Ingresar').click();
  await page.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
});
