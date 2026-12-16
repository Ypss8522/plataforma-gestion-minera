import { api } from './api.mjs';
import { busy, escape, feedback, options, roles } from './ui.mjs';
import { acreditacion } from './acreditacion.mjs';
import { frentes } from './frentes.mjs';
import { reportes } from './reportes.mjs';

const storageKey = 'panel-minero.sesion';
const root = document.querySelector('#app');
const iconos = {
  marca: 'M3 19 10 6l4 7 3-4 5 10H3Zm4 0 3-5 3 5',
  personas: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m17 0v-2a4 4 0 0 0-3-4m-3-7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  calendario: 'M4 6h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm-1 5h18M8 3v5m8-5v5',
  grafico: 'M3 3v18h18M7 16l5-6 4 3 5-7',
  salida: 'M10 17l5-5-5-5m5 5H3m9-8h7a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-7',
};
const secciones = {
  acreditacion: { titulo: 'Acreditación', icono: 'personas', vista: acreditacion },
  frentes: { titulo: 'Frentes de trabajo', icono: 'calendario', vista: frentes },
  reportes: { titulo: 'Reportes', icono: 'grafico', vista: reportes },
};
const accesos = {
  RRHH: ['acreditacion', 'frentes'],
  OPERACIONES: ['frentes', 'acreditacion'],
  GERENCIA: ['reportes', 'frentes', 'acreditacion'],
  SUPER_ADMIN: ['acreditacion', 'frentes', 'reportes'],
};

let sesion = recuperarSesion();
let mineraId = '';
let catalogos;
let seccion;
let vistaActiva;

function icono(codigo) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"' +
    ' stroke-linecap="round" stroke-linejoin="round"><path d="' + iconos[codigo] + '"/></svg>';
}

function recuperarSesion() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey));
    return stored?.accessToken && accesos[stored.usuario?.rol] ? stored : null;
  } catch {
    return null;
  }
}

function cambiarTema(minera) {
  const palettes = { antapacay: '#2454bb', 'las bambas': '#bd5212' };
  const color = minera?.tema?.colorHex ?? minera?.colorPrimario;
  const fallback = palettes[minera?.nombre?.trim().toLowerCase()] ?? '#2353b4';
  const accent = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : fallback;
  const rgb = [1, 3, 5].map((position) => Number.parseInt(accent.slice(position, position + 2), 16));
  const luminance = (values) => values.map((channel) => channel / 255).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  ).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  let legible = rgb;
  while (luminance(legible) > 0.18) legible = legible.map((channel) => Math.floor(channel * 0.9));
  document.documentElement.style.setProperty('--accent', 'rgb(' + legible.join(' ') + ')');
  document.documentElement.style.setProperty('--brand-color', accent);
  document.documentElement.dataset.tema = minera?.tema?.modo === 'oscuro' ? 'oscuro' : 'claro';
}

function salir(message = '') {
  vistaActiva?.abort();
  try { sessionStorage.removeItem(storageKey); } catch { /* El almacenamiento puede estar restringido. */ }
  sesion = null;
  catalogos = null;
  mineraId = '';
  mostrarLogin(message);
}

async function solicitar(path, config) {
  const session = sesion;
  try {
    return await api(path, { ...config, token: session?.accessToken });
  } catch (error) {
    if (error.status === 401 && sesion === session) salir('Tu sesión terminó. Vuelve a iniciar sesión.');
    throw error;
  }
}

function mostrarLogin(message = '') {
  cambiarTema();
  root.innerHTML = `
    <main class="login" id="contenido">
      <div class="login-aside">
        <div class="brand"><span class="brand-mark">${icono('marca')}</span><span>Plataforma minera</span></div>
        <div class="login-intro"><p>Panel de trabajo</p><h1>Gestión minera</h1>
          <p>Acreditación, programación de frentes y reportes.</p></div>
      </div>
      <section class="login-card" aria-labelledby="login-title">
        <h2 id="login-title">Iniciar sesión</h2>
        <form id="login-form">
          <label>Correo electrónico<input name="email" type="email" autocomplete="username" required></label>
          <label>Contraseña<input name="password" type="password" autocomplete="current-password" minlength="8" required></label>
          <p class="feedback" data-status aria-live="polite" hidden></p>
          <button type="submit" class="primary">Iniciar sesión</button>
        </form>
      </section>
    </main>`;
  const form = root.querySelector('#login-form');
  if (message) feedback(form.querySelector('[data-status]'), message, 'error');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(form, async () => {
      const data = new FormData(form);
      const result = await api('auth/login', {
        method: 'POST', body: { email: data.get('email').trim(), password: data.get('password') },
      });
      if (!accesos[result.usuario?.rol]) throw new Error('Tu cuenta no tiene acceso al panel web.');
      sesion = result;
      try { sessionStorage.setItem(storageKey, JSON.stringify(sesion)); } catch { /* Sesión en memoria. */ }
      await abrirPanel();
    }, 'Iniciando sesión…');
  });
}

async function abrirPanel() {
  const session = sesion;
  const { rol, email } = session.usuario;
  const disponibles = accesos[rol];
  seccion = disponibles[0];
  root.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">${icono('marca')}</span><span>Panel minero</span></div>
        <nav aria-label="Secciones del panel">${disponibles.map((id) =>
          '<button type="button" data-view="' + id + '">' + icono(secciones[id].icono) + secciones[id].titulo + '</button>'
        ).join('')}</nav>
      </aside>
      <div class="workspace">
        <header class="topbar">
          <label>Minera<select id="minera" disabled><option>Cargando…</option></select></label>
          <div class="account"><span><strong>${escape(roles[rol])}</strong><small>${escape(email)}</small></span>
            <button type="button" class="logout" id="salir">${icono('salida')}<span>Cerrar sesión</span></button></div>
        </header>
        <main id="contenido" tabindex="-1"></main>
      </div>
    </div>`;
  root.querySelector('#salir').addEventListener('click', () => salir());
  const selector = root.querySelector('#minera');
  selector.addEventListener('change', () => { mineraId = selector.value; mostrarVista(); });
  root.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      if (catalogos && seccion !== button.dataset.view) {
        seccion = button.dataset.view;
        mostrarVista(true);
      }
    });
  });
  const content = root.querySelector('#contenido');
  content.innerHTML = '<p class="feedback" role="status">Cargando el panel…</p>';
  try {
    const [mineras, cargos, tipos] = await Promise.all([
      solicitar('mineras'), solicitar('cargos'),
      ['RRHH', 'SUPER_ADMIN'].includes(rol) ? solicitar('documentos-tipo') : [],
    ]);
    if (session !== sesion) return;
    catalogos = { mineras, cargos, tipos };
    mineraId = mineras[0]?.id ?? '';
    selector.innerHTML = options(mineras, mineraId, 'Todas las mineras');
    selector.disabled = mineras.length === 0;
    mostrarVista();
  } catch (error) {
    if (session !== sesion) return;
    content.innerHTML = '<p class="feedback error" role="alert">' + escape(error.message) +
      '</p><button type="button" class="secondary">Reintentar</button>';
    content.querySelector('button').addEventListener('click', abrirPanel);
  }
}

function mostrarVista(focus = false) {
  vistaActiva?.abort();
  const controller = new AbortController();
  vistaActiva = controller;
  const { signal } = controller;
  const minera = catalogos.mineras.find((item) => item.id === mineraId);
  cambiarTema(minera);
  root.querySelectorAll('[data-view]').forEach((button) => {
    if (button.dataset.view === seccion) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const content = root.querySelector('#contenido');
  const container = document.createElement('div');
  content.replaceChildren(container);
  if (focus) content.focus();
  secciones[seccion].vista(container, {
    request: (path, config) => solicitar(path, { ...config, signal }),
    minera, mineraId, ...catalogos, rol: sesion.usuario.rol, empresaId: sesion.usuario.empresaId, signal,
  });
}

if (sesion) abrirPanel();
else mostrarLogin();
