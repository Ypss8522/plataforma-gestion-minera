# SCRUM-23 — Arranque y despliegue en Render

Rama `fix/SCRUM-23-arranque-render`, creada desde `origin/main` en `a9b0bfe`.

## Qué cambia

- El Blueprint ejecuta las migraciones pendientes antes de iniciar Nest. Declara las cuatro variables de notificaciones. La guía de despliegue documenta la contención entre instancias y el posible fallo de salud si una migración retrasa la apertura del puerto.
- El corte visible elegido es `2026-12-10T00:00:00-05:00`. Antes de sincronizar, el responsable debe contrastarlo con el instante real de activación de la base y conservar ese instante. En un servicio existente hay que introducir manualmente el secreto del cron, la clave de Resend y el remitente.
- Nest reúne las variables obligatorias faltantes y los errores de fecha y longitud en un único diagnóstico que solo identifica las claves. Fuera de producción, una configuración parcial o ausente de Resend pausa tanto la preparación como el consumo de lotes. Se registra un aviso por arranque. Los avisos móviles siguen disponibles. El envío se reanuda tras configurar ambas variables y reiniciar.
- La plantilla de entorno usa conexiones locales y campos vacíos para secretos. Si los valores de Supabase anteriormente versionados siguen vigentes, requieren rotación coordinada y actualización en Render. Sustituir la plantilla no revoca credenciales existentes.

## Archivos e impacto

| Rutas | Uso |
|---|---|
| `render.yaml`, `.env.example`, `docs/CI_CD.md`, `docs/NOTIFICACIONES_VENCIMIENTO.md` | Contrato de despliegue y procedimiento para configurar el entorno. |
| `src/app.module.ts`, `src/common/validar-entorno.ts` | Validación agregada antes de construir los servicios. |
| `src/notificaciones/notificaciones.config.ts`, `src/notificaciones/correos-notificaciones.service.ts` | Pausa del canal de correo antes de tocar lotes o consumir intentos. |
| `src/notificaciones/notificaciones.config.spec.ts` | Variables obligatorias e inválidas y tres combinaciones incompletas de Resend. |
| `scripts/probar-arranque.mjs`, `.github/workflows/ci.yml` | Prueba el proceso compilado en desarrollo y producción con PostgreSQL y Redis locales. El hijo recibe únicamente claves declaradas en el ejemplo. |

El cambio usa las dependencias existentes. La configuración efectiva del servicio y la entrega real de correos requieren verificación por el responsable del entorno. La prueba HTTP confirma que Nest abrió el puerto y contestó en una base migrada.

## Verificación local

| Comando o control | Resultado observado |
|---|---|
| `npm run lint` | Código de salida 0. |
| `npm run build` | Código de salida 0. |
| `npm run prisma:migrate:deploy` y políticas en PostgreSQL 16 temporal | Aplicadas correctamente en la base de pruebas. |
| `node scripts/probar-arranque.mjs` con Redis 7 local | Desarrollo sin Resend: un aviso de pausa y HTTP 200. Producción con valores ficticios de Resend: HTTP 200. |
| Prueba negativa con una copia del ejemplo sin `NOTIFICACIONES_CRON_SECRET` | Salida 1 y diagnóstico de clave ausente, incluso cuando el proceso padre tenía esa clave. |
| `npm test -- --runInBand` con las cinco variables de integración de PostgreSQL | **296 pruebas aprobadas en 30 suites**, 0 fallidas. |
