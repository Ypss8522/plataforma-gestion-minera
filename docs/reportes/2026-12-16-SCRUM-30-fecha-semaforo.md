# SCRUM-30 · Fecha de actualización del semáforo

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-30](https://fabianandrealv852.atlassian.net/browse/SCRUM-30)
- **Rama:** `feat/SCRUM-30-fecha-semaforo`
- **Estado:** listo para revisión

## 1. Resumen

La búsqueda por apellido muestra la fecha de semáforo más antigua de los documentos de cada trabajador. Las cargas nuevas tienen fecha de inicio. Los documentos anteriores conservan una fecha desconocida hasta que el worker verifica su color.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Fecha inicial y cambios de color | PostgreSQL asigna la fecha en cada alta nueva. El worker guarda la fecha junto al cambio de color. |
| Datos anteriores | La migración crea la columna nullable y establece el valor por defecto en una instrucción posterior. Así las filas existentes permanecen en `null`. |
| Búsqueda por apellido | La API devuelve el mínimo de las fechas. Si algún documento no tiene fecha, o si no hay documentos, devuelve `null`. |
| Compatibilidad con el recálculo y RLS | La búsqueda conserva su contexto por empresa y usa la misma consulta de documentos protegidos. El worker escribe la fecha en la misma transacción sin duplicar avisos. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `prisma/schema.prisma`, `prisma/migrations/20261216190000_scrum_30_estado_actualizado/migration.sql` | Añaden la fecha del semáforo sin rellenar los registros anteriores. |
| `src/acreditacion/services/recalculo-estado.service.ts` | Registra una fecha al cambiar el color o al verificar un estado histórico sin fecha. |
| `src/acreditacion/trabajadores/busqueda-trabajadores.query.ts`, `src/panel/acreditacion.mjs` | Devuelven y muestran la fecha más antigua. |
| `src/acreditacion/services/recalculo-estado.service.spec.ts`, `src/acreditacion/trabajadores/busqueda-trabajadores.postgres.spec.ts`, `src/notificaciones/notificaciones.postgres.spec.ts` | Verifican transiciones, ausencia de fecha, resumen y uso del rol restringido. |

## 4. Decisiones de diseño

La fecha representa el último cambio o la primera comprobación verificable de un registro histórico. La búsqueda toma en cuenta todas las cargas visibles, incluidas las anteriores de un mismo tipo. Un resultado sin fecha indica que el resumen carece de una fecha verificable para el conjunto completo. [Guía de búsqueda](../BUSQUEDA_TRABAJADORES.md)

## 5. Seguridad

Las consultas y escrituras pasan por las políticas RLS existentes. La migración no necesita cambiar las credenciales ni los ajustes del servicio de Render.

## 6. Cómo probarlo

Usa una base de pruebas con `DIRECT_URL` para el administrador y `DATABASE_URL` para `minera_app`.

```sh
npm run prisma:generate
npm run prisma:migrate:deploy
npm run build
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

## 7. Verificación realizada y límites

- Compilación exitosa y 355 pruebas aprobadas en 36 suites con PostgreSQL local y el rol `minera_app`.
- En una base con el esquema anterior, un documento ya guardado conservó la fecha en `null` tras migrar. Una carga nueva recibió la fecha inicial.
- El panel compilado mostró la hora de Lima y «Sin fecha» en Chromium con datos ficticios. La validación de despliegue en staging queda pendiente.

## 8. Pendientes y siguientes pasos

- [ ] Comprobar en staging la búsqueda antes y después del primer recálculo tras migrar.

## 9. Contexto para otras IAs

Conserva el orden de las dos instrucciones de la migración para que las filas existentes sigan con fecha desconocida. Mantén separados el color elegido por tipo y la fecha agregada de las cargas del trabajador.
