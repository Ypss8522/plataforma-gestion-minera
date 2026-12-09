const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const formatoNumero = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const formatoFecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' });
const colores = {
  VERDE: ['ok', 'Vigente'], AMARILLO: ['warn', 'Por vencer'], ROJO: ['danger', 'Vencido'],
  FALTANTE: ['neutral', 'Faltante'], ACTIVO: ['ok', 'Activo'], PLANIFICADO: ['info', 'Planificado'],
  CERRADO: ['neutral', 'Cerrado'], INACTIVO: ['neutral', 'Inactivo'],
  BLOQUEADO_TRANSPORTE: ['danger', 'Bloqueado para transporte'],
};
export const roles = {
  RRHH: 'RR. HH.', OPERACIONES: 'Operaciones', GERENCIA: 'Gerencia', SUPER_ADMIN: 'Administración',
};

export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
export const number = (value) => Number.isFinite(Number(value)) && value != null ? formatoNumero.format(value) : '—';
export const percent = (value) => value == null ? '—' : number(value) + ' %';
export const date = (value) => value && !Number.isNaN(Date.parse(value)) ? formatoFecha.format(new Date(value)) : '—';
export const dayValue = (value) => value?.slice(0, 10) ?? '';
export const values = (form) => Object.fromEntries([...new FormData(form)]
  .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
  .filter(([, value]) => value !== ''));
export const idPath = (id) => encodeURIComponent(id);
export const nameOf = (worker) => worker.apellidosNombres ?? [worker.nombres, worker.apellidos].filter(Boolean).join(' ');

export function options(items, selected = '', placeholder = 'Selecciona una opción') {
  return '<option value="">' + escape(placeholder) + '</option>' + items.map(({ id, nombre }) =>
    '<option value="' + escape(id) + '"' + (id === selected ? ' selected' : '') + '>' + escape(nombre) + '</option>'
  ).join('');
}

export function badge(value, fallback = 'Sin documentos') {
  const [tone, label] = colores[value] ?? ['neutral', value || fallback];
  return '<span class="badge ' + tone + '">' + escape(label) + '</span>';
}

export function table(headers, rows, label) {
  return '<div class="table-scroll" tabindex="0" role="region" aria-label="' + escape(label) + '"><table><thead><tr>' +
    headers.map((header) => '<th scope="col">' + escape(header) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
}

export const empty = (message) => '<p class="empty">' + escape(message) + '</p>';

export function feedback(element, message = '', tone = '') {
  element.textContent = message;
  element.className = 'feedback' + (tone ? ' ' + tone : '');
  element.hidden = !message;
}

export async function busy(form, task, message = 'Procesando…') {
  const status = form.querySelector('[data-status]');
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  feedback(status, message);
  try {
    await task(status);
    if (status.textContent === message) feedback(status);
  } catch (error) {
    if (error.name !== 'AbortError') feedback(status, error.message, 'error');
  } finally {
    button.disabled = false;
  }
}
