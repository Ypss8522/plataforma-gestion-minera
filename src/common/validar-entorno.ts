/** Nest ejecuta esta validación antes de construir los servicios. */
export function validarEntorno(env: Record<string, string | undefined>) {
  const requeridas = [
    'DATABASE_URL', 'DIRECT_URL', 'JWT_SECRET', 'STORAGE_ENDPOINT', 'STORAGE_BUCKET',
    'STORAGE_ACCESS_KEY_ID', 'STORAGE_SECRET_ACCESS_KEY',
    'NOTIFICACIONES_ACTIVAS_DESDE', 'NOTIFICACIONES_CRON_SECRET',
  ];
  if (env.NODE_ENV === 'production') requeridas.push('RESEND_API_KEY', 'RESEND_FROM');

  const faltantes = requeridas.filter(clave => !env[clave]?.trim());
  const errores = faltantes.length ? ['Faltan ' + faltantes.join(', ')] : [];
  const inicio = env.NOTIFICACIONES_ACTIVAS_DESDE?.trim();
  if (inicio && (!/(Z|[+-]\d{2}:\d{2})$/.test(inicio) || !Number.isFinite(Date.parse(inicio)))) {
    errores.push('NOTIFICACIONES_ACTIVAS_DESDE debe indicar un instante ISO 8601 con zona');
  }
  const secreto = env.NOTIFICACIONES_CRON_SECRET?.trim();
  if (secreto && secreto.length < 32) errores.push('NOTIFICACIONES_CRON_SECRET requiere al menos 32 caracteres');
  if (errores.length) throw new Error('Configuración de arranque incompleta o inválida. ' + errores.join('. '));
  return env;
}
