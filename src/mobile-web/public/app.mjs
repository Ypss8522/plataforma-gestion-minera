import { expiracion, solicitar } from './api.mjs';
import './actualizaciones.mjs';

const $ = selector => document.querySelector(selector);
const vista = $('#vista');
const mensaje = $('#mensaje');
const nav = $('nav');
const estados = {
  ROJO: ['✕', 'VENCIDO'], AMARILLO: ['⚠', 'POR VENCER'], VERDE: ['✓', 'VIGENTE'],
};
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'UTC' });
const sesionTerminada = 'Tu sesión terminó. Ingresa otra vez con tu usuario y contraseña.';
let sesion;
let temporizador;
let consulta;
let pantalla;

function elemento(tag, texto, clase) {
  const nodo = document.createElement(tag);
  if (texto != null) nodo.textContent = texto;
  if (clase) nodo.className = clase;
  return nodo;
}
function boton(texto, accion) {
  const btn = elemento('button', texto);
  btn.type = 'button';
  btn.addEventListener('click', accion);
  return btn;
}
function etiqueta(estado) {
  const [simbolo, nombre] = estados[estado] ?? ['?', 'SIN ESTADO'];
  const marca = elemento('span', simbolo);
  marca.setAttribute('aria-hidden', 'true');
  const badge = elemento('span', null, 'estado');
  if (Object.hasOwn(estados, estado)) badge.classList.add(estado);
  badge.append(marca, nombre);
  return badge;
}
function encabezado(titulo, descripcion) {
  const h1 = elemento('h1', titulo);
  h1.tabIndex = -1;
  vista.replaceChildren(h1);
  if (descripcion) vista.append(elemento('p', descripcion));
  h1.focus();
  window.scrollTo(0, 0);
}
function cerrar(aviso = '') {
  consulta?.abort();
  clearTimeout(temporizador);
  sesion = null;
  pantalla = 'ingreso';
  nav.hidden = true;
  $('#salir').hidden = true;
  encabezado('Ingresar', 'Consulta tus documentos y avisos de vencimiento.');
  const form = elemento('form');
  form.innerHTML = `<label>Usuario o correo electrónico<input type="text" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" required></label>
    <div><label for="clave">Contraseña</label><div class="clave">
    <input id="clave" name="password" type="password" autocomplete="current-password" required>
    <button type="button" aria-controls="clave" id="mostrar">Mostrar</button></div></div>
    <button class="primario" type="submit">Ingresar</button>`;
  vista.append(form, boton('Primer acceso u olvidé mi contraseña', abrirCodigo));
  mensaje.textContent = aviso;
  $('#mostrar').onclick = event => {
    const input = form.elements.password;
    input.type = input.type === 'password' ? 'text' : 'password';
    event.currentTarget.textContent = input.type === 'password' ? 'Mostrar' : 'Ocultar';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]');
    if (submit.disabled) return;
    submit.disabled = true;
    mensaje.textContent = 'Ingresando…';
    consulta = new AbortController();
    const { signal } = consulta;
    try {
      const { accessToken, usuario } = await solicitar('auth/login', {
        signal, method: 'POST', body: { email: form.elements.email.value.trim(), password: form.elements.password.value },
      });
      if (signal.aborted) return;
      if (usuario.rol !== 'TRABAJADOR') return cerrar('Para ingresar, usa tu cuenta de trabajador.');
      const vence = expiracion(accessToken);
      sesion = { token: accessToken, vence };
      temporizador = setTimeout(() => cerrar(sesionTerminada), vence - Date.now());
      nav.hidden = false;
      $('#salir').hidden = false;
      abrir('inicio');
    } catch (error) {
      if (!signal.aborted) mensaje.textContent = error.status === 401
        ? 'Revisa tu usuario y contraseña e intenta otra vez.' : textoError(error);
    } finally { submit.disabled = false; }
  };
}

function abrirCodigo() {
  consulta?.abort();
  pantalla = 'codigo';
  mensaje.textContent = '';
  encabezado('Crea tu contraseña', 'Pide un código a Recursos Humanos. Tienes 30 minutos para usarlo.');
  const form = elemento('form');
  form.innerHTML = `<label>Código de acceso<input name="codigo" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" maxlength="128" required></label>
    <label>Nueva contraseña<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label>
    <label>Repite tu contraseña<input name="repetir" type="password" autocomplete="new-password" required></label>
    <button class="primario" type="submit">Guardar contraseña</button>`;
  vista.append(form, boton('Volver a ingresar', () => cerrar()));
  form.onsubmit = async (event) => {
    event.preventDefault();
    const { codigo, password, repetir } = form.elements;
    if (password.value !== repetir.value) {
      mensaje.textContent = 'Las contraseñas deben coincidir.';
      repetir.focus();
      return;
    }
    if (new TextEncoder().encode(password.value).length > 72) {
      mensaje.textContent = 'La contraseña es demasiado larga. Prueba con una más corta.';
      password.focus();
      return;
    }
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    consulta = new AbortController();
    const { signal } = consulta;
    try {
      await solicitar('auth/acceso-trabajador', { method: 'POST', signal,
        body: { codigo: codigo.value.trim(), password: password.value } });
      if (!signal.aborted) cerrar('Contraseña guardada. Ya puedes ingresar.');
    } catch (error) {
      if (!signal.aborted) mensaje.textContent = error.status === 400
        ? 'Revisa el código. Usa 10 caracteres o más. Si el código venció, pide otro a Recursos Humanos.'
        : textoError(error);
    } finally { submit.disabled = false; }
  };
}

function textoError(error) {
  if (error.status === 429) return 'Hay muchos intentos. Espera un minuto y vuelve a intentar.';
  if (error.status === 403) return 'No tienes acceso. Consulta con Recursos Humanos.';
  if (error.status === 404) return 'No encontramos tus datos. Consulta con Recursos Humanos.';
  if (error instanceof TypeError || !navigator.onLine) return 'Sin conexión. Revisa tu internet y vuelve a intentar.';
  return 'No pudimos completar la consulta. Vuelve a intentar.';
}
function fallo(error, signal, reintentar) {
  if (signal.aborted) return;
  if (error.status === 401) return cerrar(sesionTerminada);
  mensaje.textContent = textoError(error);
  vista.append(boton('Reintentar', reintentar));
}
function vencimiento(valor) {
  return valor ? 'Vencimiento: ' + fecha.format(new Date(valor)) : 'Sin fecha de vencimiento registrada';
}
function resumen(datos) {
  const nombre = datos.trabajador.nombres.trim().split(/\s+/)[0];
  if (nombre) vista.querySelector('h1').textContent = 'Hola, ' + nombre;
  vista.append(elemento('h2', 'Mis documentos registrados'));
  vista.append(elemento('p', 'Consulta el estado de un documento por tipo. La habilitación depende de los requisitos de tu minera y cargo.'));
  if (!datos.documentos.length) {
    vista.append(elemento('p', 'Todavía no tienes documentos registrados.'));
    return;
  }
  const grupo = elemento('div', null, 'resumen');
  for (const estado of Object.keys(estados)) {
    const cantidad = datos.documentos.filter(doc => doc.estadoSemaforo === estado).length;
    const btn = boton('', () => abrir('documentos', estado));
    btn.append(etiqueta(estado), elemento('span', String(cantidad), 'cantidad'));
    grupo.append(btn);
  }
  vista.append(grupo);
}
function documentos(filas, filtro) {
  const label = elemento('label', 'Mostrar por estado');
  const selector = elemento('select');
  for (const [valor, nombre] of [['', 'Todos'], ...Object.entries(estados).map(([k, v]) => [k, v[1]])]) {
    selector.add(new Option(nombre, valor));
  }
  selector.value = filtro;
  label.append(selector);
  const lista = elemento('ul', null, 'lista');
  const vacio = elemento('p', 'No hay documentos para este estado.');
  vista.append(label, lista, vacio);
  function filtrar() {
    lista.replaceChildren();
    for (const doc of filas.filter(doc => !selector.value || doc.estadoSemaforo === selector.value)) {
      const item = elemento('li', null, 'ficha');
      item.append(elemento('h2', doc.documentoTipo), etiqueta(doc.estadoSemaforo), elemento('p', vencimiento(doc.fechaVencimiento)));
      lista.append(item);
    }
    vacio.hidden = lista.childElementCount > 0;
  }
  selector.onchange = () => { filtrar(); mensaje.textContent = 'Documentos encontrados: ' + lista.childElementCount; };
  filtrar();
}
function avisos(datos, signal) {
  const lista = elemento('ul', null, 'lista');
  for (const aviso of datos.notificaciones) {
    const item = elemento('li', null, 'ficha');
    item.append(elemento('h2', aviso.documentoTipo), etiqueta(aviso.estado), elemento('p', vencimiento(aviso.fechaVencimiento)));
    if (aviso.leidaEn) item.append(elemento('p', 'Leído'));
    else {
      const btn = boton('Marcar como leído', async () => {
        btn.disabled = true;
        try {
          await solicitar('mobile/mis-notificaciones/' + encodeURIComponent(aviso.id) + '/leida', { method: 'PATCH', token: sesion.token, signal });
          if (signal.aborted) return;
          const leido = elemento('p', 'Leído');
          leido.tabIndex = -1;
          btn.replaceWith(leido);
          leido.focus();
          mensaje.textContent = 'Aviso marcado como leído.';
        } catch (error) {
          if (signal.aborted) return;
          if (error.status === 401) return cerrar(sesionTerminada);
          mensaje.textContent = textoError(error);
          btn.disabled = false;
        }
      });
      item.append(btn);
    }
    lista.append(item);
  }
  vista.append(lista);
  if (!lista.childElementCount) vista.append(elemento('p', 'Todavía no tienes avisos de vencimiento.'));
  const acciones = elemento('div', null, 'paginas');
  if (datos.page > 1) acciones.append(boton('Anterior', () => abrir('avisos', '', datos.page - 1)));
  if (datos.page * datos.limit < datos.total) acciones.append(boton('Siguiente', () => abrir('avisos', '', datos.page + 1)));
  vista.append(acciones);
}
async function abrir(destino, filtro = '', pagina = 1) {
  if (!sesion || Date.now() >= sesion.vence) return cerrar(sesionTerminada);
  consulta?.abort();
  consulta = new AbortController();
  const { signal } = consulta;
  pantalla = destino;
  for (const btn of nav.querySelectorAll('button')) {
    if (btn.dataset.vista === destino) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  encabezado({ inicio: 'Mi inicio', documentos: 'Mis documentos', avisos: 'Mis avisos' }[destino]);
  mensaje.textContent = 'Cargando…';
  try {
    const ruta = destino === 'avisos' ? 'mobile/mis-notificaciones?page=' + pagina + '&limit=20' : 'mobile/mi-estado';
    const datos = await solicitar(ruta, { token: sesion.token, signal });
    if (signal.aborted) return;
    mensaje.textContent = '';
    if (destino === 'inicio') resumen(datos);
    if (destino === 'documentos') documentos(datos.documentos, filtro);
    if (destino === 'avisos') avisos(datos, signal);
  } catch (error) { fallo(error, signal, () => abrir(destino, filtro, pagina)); }
}
$('#salir').onclick = () => cerrar('Cerraste tu sesión.');
for (const btn of nav.querySelectorAll('button')) btn.onclick = () => abrir(btn.dataset.vista);
window.addEventListener('pagehide', () => cerrar());
window.addEventListener('offline', () => {
  if (sesion) {
    consulta?.abort();
    encabezado('Sin conexión', 'Conéctate para ver tus documentos y avisos.');
    mensaje.textContent = 'Sin conexión.';
    vista.append(boton('Reintentar', () => abrir(pantalla)));
  } else mensaje.textContent = 'Sin conexión. Conéctate para ingresar.';
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && sesion && Date.now() >= sesion.vence) cerrar(sesionTerminada);
});
cerrar(navigator.onLine ? '' : 'Sin conexión. Conéctate para ingresar.');
