# Avisos de vencimiento

La bandeja móvil registra una entrada por documento y estado AMARILLO o ROJO. Un trabajador autenticado consulta `GET /api/v1/mobile/mis-notificaciones?page=1&limit=20` y marca como leída mediante `PATCH /api/v1/mobile/mis-notificaciones/:id/leida`. El máximo por página es 100. La lectura, la actualización y la política RLS usan el trabajador del JWT.

A las 07:00 de America/Lima se agrupan las alertas pendientes registradas hasta ese corte en un correo por trabajador activo con cuenta vinculada. Los cambios posteriores pasan al siguiente corte. Cada cuenta activa de RRHH con empresa recibe el resumen de esa empresa, con los documentos por vencer y vencidos que requieren seguimiento. La hora efectiva depende de la disponibilidad del backend.

## Staging y producción

Configura en el entorno del backend `NOTIFICACIONES_ACTIVAS_DESDE` (instante ISO 8601 con zona), `NOTIFICACIONES_CRON_SECRET` (secreto aleatorio de al menos 32 caracteres), `RESEND_API_KEY` (clave de envío) y `RESEND_FROM` (dirección del dominio remitente). Resend exige verificar un dominio o subdominio propio mediante SPF y DKIM para enviar a destinatarios arbitrarios. El remitente de pruebas permite enviar al correo asociado con la cuenta. El plan gratuito admite 100 correos al día en total. [Dominios de Resend](https://resend.com/docs/dashboard/domains/introduction) · [Plan gratuito](https://resend.com/pricing)

Para despertar Render y ejecutar ambos procesos, programa un POST a `/api/v1/interno/notificaciones/ejecutar` con el secreto en la cabecera `X-Notificaciones-Secret`. Espera 202. Programa el disparador a las 07:00 de Lima y mantenlo periódico si quieres procesar reintentos mientras Render Free está suspendido. Producción requiere una instancia siempre activa o un cron externo. La base conserva los avisos y los envíos, incluso si se pierde la cola en Redis.

Resend recibe direcciones de correo, contenido de avisos y, en el resumen de RRHH, nombres de trabajadores y datos de vencimiento de documentos. Los mensajes excluyen DNI, archivos y enlaces de almacenamiento. Web Push queda para la etapa PWA.

## Entrega y recuperación

El cambio de color y el registro se confirman juntos. La fecha de activación excluye las alertas históricas del mismo estado. Un documento histórico que pasa a un estado nuevo después de la activación puede generar ese nuevo aviso. El resumen incluye los pendientes actuales aunque su semáforo ya estuviera en alerta al activar el sistema.

Los estados del envío agrupado son `PENDIENTE`, `ENVIADO`, `FALLIDO` y `OMITIDO`. `ENVIADO` significa que Resend aceptó el mensaje. El envío se reserva y el proveedor recibe la misma clave y contenido en cada intento. Los errores temporales reintentan con esperas de 1, 5, 30 y 120 minutos. Hay hasta cinco intentos en el día local. Los fallos definitivos conservan el aviso en la bandeja. Un lote vencido que nunca se intentó deja sus avisos disponibles para el siguiente corte. Un lote con intentos se cierra al vencer para evitar duplicar una entrega de resultado incierto.

El sistema reserva hasta 100 correos distintos por fecha local, incluidos los de RRHH. Otros envíos de una misma cuenta de Resend también consumen la cuota de esa cuenta. Los trabajadores sin cuenta activa conservan sus alertas en la bandeja para cuando tengan acceso.
