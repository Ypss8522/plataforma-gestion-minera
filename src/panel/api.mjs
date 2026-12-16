export class ApiError extends Error {
  constructor(status, body) {
    const message = body?.error?.message ?? body?.message;
    super(Array.isArray(message) ? message.join('. ') : message || (
      status === 413 ? 'El archivo excede el tamaño permitido.' : 'La solicitud no pudo completarse.'
    ));
    this.status = status;
    this.detail = body?.error?.detalle;
  }
}

export async function api(path, { method = 'GET', body, token, signal, query } = {}) {
  const url = new URL('/api/v1/' + path, location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }

  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(url, {
      method, headers, signal, cache: 'no-store',
      body: body === undefined || multipart ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('No se pudo conectar con el servidor. Intenta nuevamente.');
  }

  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, payload);
  if (payload === null) throw new Error('El servidor devolvió una respuesta inválida.');
  return payload;
}
