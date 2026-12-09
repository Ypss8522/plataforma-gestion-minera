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

## Revisión previa a staging

- **Cuota y recuperación.** Si ya se reservaron 100 correos, los avisos que quedaron en lotes sin ningún intento conservan su entrada en la bandeja y se agrupan de nuevo en el siguiente corte diario disponible. Los resúmenes del día siguiente se generan con la lista actual de pendientes. Los lotes con algún intento conservan su resultado y su clave para evitar repetir una entrega incierta. Dimensiona el plan de envío según los picos de trabajadores y destinatarios de RRHH.
- **Cron.** La API compara los hashes SHA-256 del secreto configurado y del recibido mediante `timingSafeEqual`. La ruta tiene un límite de cinco solicitudes por minuto y por IP de origen, con respuesta 429 al superarlo.
- **Base de datos.** Usa el rol `postgres` por `DIRECT_URL` en el puerto 5432 para ejecutar migraciones revisadas. El backend usa `minera_app` sin bypass. En SCRUM-28 conserva el acceso de `SISTEMA_NOTIFICACIONES` para lectura de documentos, trabajadores, tipos y cuentas, actualización del semáforo y gestión de avisos y lotes. Conserva el aislamiento del trabajador por `app.trabajador_id` y los permisos de inserción que permiten guardar el aviso junto a una carga autorizada.
- **Datos personales.** Registra a Resend como proveedor del correo y revisa con el cliente los países y condiciones de tratamiento de datos antes de habilitar envíos con datos reales. El resumen actual transmite nombres, tipos de documento y vencimientos junto con la dirección del destinatario. El cliente debe decidir si conserva los nombres completos, usa iniciales o recibe solo recuentos con un enlace autenticado a la plataforma. Esta revisión cubre el posible flujo transfronterizo y la información a los titulares conforme a la Ley 29733 y su reglamento. Para pruebas de staging usa datos sintéticos. [Reglamento de la Ley 29733](https://www.gob.pe/institucion/anpd/normas-legales/6554453-n-016-2024-jus) · [ANPD sobre flujo transfronterizo](https://www.gob.pe/9253-inscribir-flujo-transfronterizo-de-datos-personales)
