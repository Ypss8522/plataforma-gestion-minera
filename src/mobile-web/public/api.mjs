const base = document.querySelector('meta[name="api-origin"]').content;
export async function solicitar(ruta, { token, signal, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + '/api/v1/' + ruta, {
    method, signal, headers, body: body && JSON.stringify(body),
    cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw Object.assign(new Error('Solicitud rechazada'), { status: response.status });
  return response.status === 204 ? null : response.json();
}
export function expiracion(token) {
  const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
  const { exp } = JSON.parse(atob(payload));
  if (!Number.isSafeInteger(exp) || exp <= Date.now() / 1000) throw new Error('Token vencido');
  return exp * 1000;
}
