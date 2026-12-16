# SCRUM-41, SCRUM-43 y SCRUM-44 · Sesiones, privacidad y acceso de trabajadores

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-41](https://fabianandrealv852.atlassian.net/browse/SCRUM-41), [SCRUM-43](https://fabianandrealv852.atlassian.net/browse/SCRUM-43) y [SCRUM-44](https://fabianandrealv852.atlassian.net/browse/SCRUM-44)
- **Rama:** `feat/SCRUM-41-43-44-acceso-trabajadores`
- **Estado:** listo para revisión

## 1. Resumen

El backend confirma que cada JWT pertenece a una cuenta activa y puede revocar la sesión tras una baja o un cambio de contraseña. La respuesta móvil de acreditación usa el primer nombre para el saludo. RR. HH. puede dar acceso individual o masivo y emitir códigos de recuperación desde el panel.

## 2. Criterios de aceptación

| Historia | Entrega |
| --- | --- |
| SCRUM-41 | Firma y verificación con `HS256`, estado activo consultado por solicitud y versión de sesión que cambia con la contraseña y con la baja o reactivación. |
| SCRUM-43 | `mi-estado` consulta el nombre para el saludo y devuelve únicamente el primer nombre del trabajador. La PWA conserva el recorrido de consulta. |
| SCRUM-44 | Alta por RR. HH. en la ficha y mediante la columna opcional `correoAcceso`. Un usuario asignado permite ingresar sin correo propio. El código de 30 minutos permite establecer o recuperar la contraseña y se consume atómicamente. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `prisma/schema.prisma` y migración `20261216180000_scrum_41_44_acceso_trabajadores` | Versión de sesión, códigos con vencimiento y desactivación de cuentas vinculadas. |
| `src/auth/` | Verifica la sesión, crea y recupera cuentas, limita y audita el canje. |
| `src/acreditacion/trabajadores/`, `src/panel/` | Gestiona cuentas por expediente o mediante importación de trabajadores. |
| `src/mobile/`, `src/mobile-web/`, `tests/mobile-web/` | Minimiza el contrato, añade la pantalla de primer acceso y prueba el recorrido en el navegador. |
| `docs/SEGURIDAD_BD.md`, `docs/PWA_TRABAJADOR.md`, `docs/CARGA_TRABAJADORES.md` | Documenta sesiones, carga de cuentas y entrega de códigos. |

## 4. Decisiones de diseño

Se mantuvieron las 8 h del JWT para evitar reingresos durante el turno. La consulta del registro activo se hace por solicitud y sin caché, de modo que una baja surte efecto en la siguiente consulta. El usuario asignado para quienes carecen de correo fue confirmado para el piloto. La rama usa SCRUM-40 como base para conservar sus guards globales al añadir las nuevas rutas.

## 5. Seguridad

Los códigos se entregan en privado y la base guarda solo su hash. Un trabajador elige su contraseña en la PWA. El canje limita los intentos, usa una respuesta común para códigos inválidos y deja registro sin datos personales. RR. HH. solo puede gestionar las cuentas de su empresa. Después del despliegue las sesiones emitidas antes del cambio requieren iniciar sesión de nuevo.

## 6. Cómo probarlo

Configura una base de pruebas, aplica las migraciones y ejecuta:

```sh
npm run prisma:generate
npm run build
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
npm run lint:mobile
npm ci --prefix tests/mobile-web
CHROME_BIN=/usr/bin/chromium node --test tests/mobile-web/pwa.test.mjs
```

## 7. Verificación realizada y límites

- 353 pruebas aprobadas en 36 suites con PostgreSQL y `minera_app`. La integración HTTP cubre algoritmo rechazado, revocación, caducidad, canje concurrente, aislamiento por empresa, límite de intentos y carga masiva.
- La migración se probó sobre dos cuentas ficticias del esquema anterior. La cuenta activa conservó su contraseña y la vinculada a un trabajador inactivo quedó desactivada.
- Nueve pruebas de la PWA aprobadas en Chromium. Se probó también el panel compilado con respuestas ficticias para alta individual, simulación multipart, alta masiva y ocultación de códigos.
- La revisión de usabilidad con trabajadores del público objetivo y las comprobaciones en staging quedan pendientes.

## 8. Pendientes y siguientes pasos

- [ ] Fusionar SCRUM-36 y SCRUM-40, actualizar la base del PR conjunto y verificar CI.
- [ ] En staging, repetir el alta y la recuperación con RR. HH. y trabajadores del piloto. Registrar quién participó y en qué pasos necesitó ayuda.

## 9. Contexto para otras IAs

Las rutas de emisión requieren rol y ámbito de empresa. Los códigos aparecen solo en la respuesta de emisión. La API pública acepta únicamente un código para cambiar la contraseña y no consulta si un correo existe. Las revocaciones se aplican en PostgreSQL para que los cambios de contraseña y de estado tengan el mismo efecto desde cualquier entrada.
