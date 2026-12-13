const comprobaciones = [
  ['API y dependencias', 'MONITOR_BACKEND_URL', '/api/v1/health/ready', async (respuesta) =>
    (await respuesta.json()).status === 'ok'],
  ['Panel web', 'MONITOR_BACKEND_URL', '/panel/', async (respuesta) =>
    (await respuesta.text()).includes('<title>Panel minero</title>')],
  ['App del trabajador', 'MONITOR_PWA_URL', '/', async (respuesta, opciones) => {
    const html = await respuesta.text();
    const ruta = html.match(/href="(\/v-[0-9a-f]{20}\/manifest\.webmanifest)"/)?.[1];
    if (!ruta) return false;
    const manifiesto = await fetch(new URL(ruta, respuesta.url), opciones);
    return manifiesto.ok && (await manifiesto.json()).start_url === '/';
  }],
];

for (const variable of new Set(comprobaciones.map(([, nombre]) => nombre))) {
  const origin = process.env[variable];
  const url = URL.canParse(origin) ? new URL(origin) : null;
  const local = url?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!url || (!local && url.protocol !== 'https:') || url.origin !== origin) {
    console.error(variable + ' debe ser un origen HTTPS sin ruta ni barra final. HTTP se admite en localhost.');
    process.exit(1);
  }
}

const resultados = await Promise.all(comprobaciones.map(async ([etiqueta, variable, ruta, esperado]) => {
  try {
    const opciones = {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
    };
    const respuesta = await fetch(new URL(ruta, process.env[variable]), opciones);
    if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
    if (!await esperado(respuesta, opciones)) throw new Error('Respuesta inesperada');
    console.log(etiqueta + ' · OK');
    return true;
  } catch (error) {
    const detalle = error.name === 'TimeoutError' ? 'Tiempo de espera agotado' : error.message;
    console.error(etiqueta + ' · ' + detalle);
    return false;
  }
}));

if (resultados.includes(false)) process.exitCode = 1;
