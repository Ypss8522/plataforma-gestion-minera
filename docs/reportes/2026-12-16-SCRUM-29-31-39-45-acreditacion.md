# SCRUM-29, SCRUM-31, SCRUM-39 y SCRUM-45 · Renovaciones, frentes y dependencias

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-29](https://fabianandrealv852.atlassian.net/browse/SCRUM-29), [SCRUM-31](https://fabianandrealv852.atlassian.net/browse/SCRUM-31), [SCRUM-39](https://fabianandrealv852.atlassian.net/browse/SCRUM-39) y [SCRUM-45](https://fabianandrealv852.atlassian.net/browse/SCRUM-45)
- **Rama:** `feat/SCRUM-29-31-39-45-acreditacion`
- **Estado:** listo para revisión

## 1. Resumen

RR. HH. puede vincular una renovación a un documento anterior del mismo trabajador y tipo. La búsqueda, la matriz, los avisos nuevos y la PWA consideran las evidencias sin sucesor. Operaciones recibe las alertas de los miembros antes de modificar fechas de un frente. El CI comprueba el umbral alto de dependencias de ejecución.

## 2. Criterios de aceptación

| Historia | Entrega |
| --- | --- |
| SCRUM-29 | La renovación y el documento se guardan juntos. Un anterior admite un sucesor. Se permiten documentos independientes del mismo tipo. |
| SCRUM-31 | Cambiar fechas reevalúa al personal con la validación existente por tramos de vigencia. Para guardar con alertas se requiere un rol habilitado y un motivo que queda auditado. |
| SCRUM-39 | Se actualizaron componentes HTTP y de importación, bcrypt y dependencias transitivas. CLI y tipos se movieron a desarrollo. CI bloquea alertas altas y críticas de ejecución. |
| SCRUM-45 | La PWA presenta una evidencia por tipo y conserva el contrato de respuesta. Prioriza verde sobre amarillo y amarillo sobre rojo. |

## 3. Archivos

| Rutas | Cambio |
| --- | --- |
| `prisma/schema.prisma` y la migración `20261216200000_scrum_29_renovacion_documentos` | Relación de renovación sin asignación retroactiva. |
| `src/acreditacion/`, `src/notificaciones/`, `src/mobile/` y `src/panel/acreditacion.mjs` | Alta, selección y consumo de documentos sin sucesor. |
| `src/operaciones/` y `src/panel/frentes.mjs` | Evaluación de fechas, detalle, override y auditoría. |
| `package.json`, `package-lock.json`, `.github/workflows/ci.yml` | Dependencias actualizadas y umbral de auditoría de ejecución. |

## 4. Decisiones de diseño

- La renovación es explícita. Las cargas antiguas ambiguas se conservan y RR. HH. decide qué versión sustituir en la siguiente renovación. Los avisos ya preparados o enviados conservan el estado con el que fueron generados.
- Al editar fechas se evalúan los cambios de versión que caen dentro del nuevo rango. Una edición de matriz sin cambio de fechas conserva el proceso de recálculo actual.
- Mientras se revisa SCRUM-33, su rama sirve de base al PR para que la renovación aproveche la compensación en R2. Una vez fusionada, el PR puede apuntar a `main`.

## 5. Seguridad y compatibilidad

El reemplazo se verifica en el ámbito autorizado y la clave única resuelve intentos concurrentes. El endpoint de consulta móvil mantiene el aislamiento del trabajador. El override de programación registra usuario, motivo, rango anterior, nuevo rango y miembros afectados.

Dentro de NestJS 10 se corrigieron las alertas de ejecución altas y críticas observadas. Quedaron alertas moderadas asociadas a los paquetes de NestJS y Bull, al detector `file-type`, y al árbol `exceljs → archiver → glob/zip-stream`. Las correcciones recomendadas por npm para esos grupos requieren actualizar versiones principales, migrar dependencias o cambiar componentes de importación. Se conservó la validación por tamaño, entradas y lectura del XLSX al actualizar `unzipper`. [Documentación de npm audit](https://docs.npmjs.com/cli/commands/npm-audit)

## 6. Cómo probarlo

```sh
npm run prisma:generate
npm run prisma:migrate:deploy
npm run build
npm audit --omit=dev --audit-level=high
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
CHROME_BIN=/usr/bin/chromium node --test tests/mobile-web/pwa.test.mjs
```

## 7. Verificación realizada y límites

- 373 pruebas de backend en 38 suites con PostgreSQL local, incluidas la renovación concurrente, el rollback y la revalidación de fechas con el rol restringido. Nueve pruebas de la PWA en Chromium.
- Auditoría de producción de 43 alertas, incluidas 13 altas y 2 críticas, a 14 moderadas. La verificación se realizó con el registro npm y el lockfile del PR.
- La validación con datos del piloto y el despliegue de staging quedan pendientes.

## 8. Pendientes y siguientes pasos

- [ ] Tras fusionar SCRUM-33, apuntar este PR a `main` y volver a correr CI.
- [ ] Confirmar la renovación, las alertas de frentes y los avisos en staging con datos ficticios.

## 9. Contexto para otras IAs

Usa la relación de sucesor para excluir documentos reemplazados de la evidencia actual. Conserva la autorización y compensación del alta. Mantén la verificación de fechas y la auditoría en la misma transacción de programación.
