import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function servir(handler, port) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  } };
}
export async function entorno({ demo = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'pwa-minera-'));
  const config = { rechazar: false, demora: 0, segundos: 28800, rol: 'TRABAJADOR' };
  const cuentas = new Map();
  let codigoUsado = false;
  const leidos = new Set();
  const fecha = dias => new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
  const tipos = ['Licencia de conducir', 'Curso de seguridad', 'Examen médico'];
  const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  const site = await servir(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    try {
      const name = path === '/' ? '/index.html' : path;
      const bytes = await readFile(join(dir, name));
      res.writeHead(200, {
        'Content-Type': mime[extname(name)], 'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': name === '/sw.js'
          ? "default-src 'none'; connect-src 'self'; script-src 'self'"
          : "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      }).end(bytes);
    } catch { res.writeHead(404).end(); }
  }, demo ? 4173 : 0);
  const api = await servir(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', site.origin);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    if (req.url === '/api/v1/auth/login' && req.method === 'POST') {
      let body = '';
      for await (const data of req) body += data;
      const { email, password } = JSON.parse(body);
      const cuentaAsignada = email === 'trab-12345678ab' && codigoUsado && password === 'mi nueva clave';
      if (!cuentaAsignada && (!['rosa@example.test', 'luis@example.test'].includes(email) || password !== 'solo-demo')) {
        return res.writeHead(401).end();
      }
      const payload = Buffer.from(JSON.stringify({ sub: email, exp: Math.floor(Date.now()/1000) + config.segundos })).toString('base64url');
      const token = 'demo.' + payload + '.local';
      cuentas.set(token, cuentaAsignada || email.startsWith('rosa') ? 'Rosa' : 'Luis');
      return res.end(JSON.stringify({ accessToken: token, usuario: { rol: config.rol } }));
    }
    if (req.url === '/api/v1/auth/acceso-trabajador' && req.method === 'POST') {
      let body = '';
      for await (const data of req) body += data;
      const { codigo, password } = JSON.parse(body);
      if (codigoUsado || codigo !== 'codigo-local' || password !== 'mi nueva clave') return res.writeHead(400).end();
      codigoUsado = true;
      return res.writeHead(204).end();
    }
    const nombre = cuentas.get(req.headers.authorization?.slice(7));
    if (config.rechazar || !nombre) return res.writeHead(401).end();
    if (req.url === '/api/v1/mobile/mi-estado') {
      if (config.demora) await new Promise(resolve => setTimeout(resolve, config.demora));
      return res.end(JSON.stringify({ trabajador: { nombres: nombre }, contextos: [],
        documentos: tipos.map((tipo, i) => ({ documentoTipo: tipo, estadoSemaforo: ['ROJO','AMARILLO','VERDE'][i], fechaVencimiento: fecha([-3,12,70][i]) })) }));
    }
    if (req.url === '/api/v1/mobile/mis-notificaciones?page=1&limit=20') {
      return res.end(JSON.stringify({ page: 1, limit: 20, total: 1, trabajadorId: nombre, notificaciones: [
        { id: 'b5798373-7207-4f76-ae16-cab17015df13', documentoTipo: tipos[0], estado: 'ROJO',
          fechaVencimiento: fecha(-3), leidaEn: leidos.has(nombre) ? fecha(0) : null },
      ] }));
    }
    if (req.url.endsWith('/b5798373-7207-4f76-ae16-cab17015df13/leida') && req.method === 'PATCH') {
      leidos.add(nombre);
      return res.writeHead(204).end();
    }
    res.writeHead(404).end();
  }, demo ? 4174 : 0);
  const build = () => execFileSync(process.execPath, ['src/mobile-web/build.mjs', dir], {
    env: { ...process.env, MOBILE_API_BASE_URL: api.origin },
  });
  build();
  return { site, api, config, dir, async close() {
    await Promise.all([site.close(), api.close()]);
    await rm(dir, { recursive: true, force: true });
  } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = await entorno({ demo: true });
  console.log('Demo local con datos ficticios:', demo.site.origin);
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, async () => { await demo.close(); process.exit(); });
}
