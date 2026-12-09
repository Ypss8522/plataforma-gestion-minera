# SCRUM-22 — Reportes de Gerencia

- **Fecha** 2026-12-09
- **Jira** SCRUM-22, SCRUM Sprint 4, épica SCRUM-8. Responsable Fabian Andre Alvarez Llave.
- **Rama** `feat/SCRUM-22-reportes-gerencia`
- **Estado** Listo para revisión técnica.

## 1. Resumen

Las rutas de Gerencia entregan avance de acreditación, distribución por minera y cargo, tendencia diaria y tiempos de habilitación. PostgreSQL registra los cambios de los contextos de acreditación y conserva la fecha conocida en que cada contexto llegó al 100 %.

## 2. Criterios de aceptación

| Criterio | Cómo se cumple |
| --- | --- |
| Series de avance y distribución | `GET /api/v1/reportes/personal-100-porciento` devuelve `resumen`, `distribucionPorMinera`, `distribucionPorCargo`, `distribucionPorMineraYCargo` y `tendenciaHistorica`. |
| Promedio, mediana y P90 del lead time | `GET /api/v1/reportes/lead-time-habilitacion` devuelve los tres indicadores, el tamaño de la muestra y una serie agrupada por día de habilitación. |
| Filtros | Ambas rutas aceptan `mineraId`, `cargoId`, `desde` y `hasta`. Los IDs son UUID y las fechas usan `AAAA-MM-DD`. |
| Tendencia del personal al 100 % | Cada punto diario contiene el número y el porcentaje de trabajadores al 100 %, el total de trabajadores y de contextos y el avance promedio. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/gerencia/gerencia.controller.ts` y `src/gerencia/reportes-query.dto.ts` | Rutas, filtros y validación de fechas. |
| `src/gerencia/gerencia.service.ts` | Resúmenes, distribuciones y series en PostgreSQL. |
| `prisma/schema.prisma` y `prisma/migrations/20261209160000_scrum_22_historial_acreditacion/migration.sql` | Modelo, registro transaccional, línea base y política RLS. |
| `src/prisma/prisma.service.ts` | Permite que las consultas del resumen y la tendencia compartan una vista consistente. |
| `src/gerencia/reportes.postgres.spec.ts` y `.github/workflows/ci.yml` | Pruebas HTTP, JWT, RLS y PostgreSQL en CI. |

## 4. Decisiones de diseño

- Las fechas del rango son inclusivas en `America/Lima`. Por defecto se consultan 30 días hasta hoy. Con `hasta` explícito y sin `desde`, se incluyen los 30 días que terminan en `hasta`. El máximo es 366 días.
- El resumen y las distribuciones muestran el cierre de `hasta`. Una persona cuenta una sola vez dentro de cada agrupación y se considera al 100 % si cumple en al menos uno de los contextos filtrados. El avance medio asigna el mismo peso a cada contexto trabajador–minera–cargo. Esto precisa el conteo de personas de la ruta original, que sumaba contextos.
- El lead time se calcula desde `fechaIngreso` hasta la primera habilitación válida conocida de cada contexto. Usa días transcurridos redondeados, mediana y P90 interpolados. Una rehabilitación posterior conserva la primera muestra. Una serie de lead time incluye los días con muestras y los indicadores generales valen cero cuando la muestra está vacía.
- La tendencia empieza con el estado observado al aplicar la migración o crear el primer contexto del grupo. Para estados previos, el lead time puede usar la fecha de habilitación que aún se conserve en la línea base. El borrado físico de un contexto elimina su serie por cascada. La baja lógica conserva el contexto y su historial.

## 5. Seguridad

Las rutas requieren JWT con rol `GERENCIA` o `SUPER_ADMIN`. Los filtros se enlazan como parámetros de SQL. RLS protege la lectura del historial y el trigger registra cambios en la misma transacción de escritura. Los agregados incluyen los contextos que Gerencia puede consultar en el alcance global definido para este módulo.

## 6. Cómo probarlo

Con `DATABASE_URL` y `DIRECT_URL` apuntando a PostgreSQL de pruebas, ejecutar:

```sh
npm run prisma:generate
npm run prisma:migrate:deploy
SCRUM22_TEST_DATABASE_URL="$DATABASE_URL" npm test -- --runInBand src/gerencia/reportes.postgres.spec.ts
npm run build
```

Ejemplo con un token de Gerencia:

```text
GET /api/v1/reportes/personal-100-porciento?desde=2026-12-01&hasta=2026-12-09
GET /api/v1/reportes/lead-time-habilitacion?desde=2026-12-01&hasta=2026-12-09
```

## 7. Verificación realizada y alcance

- Las cinco migraciones se aplicaron en PostgreSQL local con UTF-8. Se verificó la carga inicial sobre un contexto preexistente y que revertir un cambio también revierte su historial.
- Pasaron las 287 pruebas de las 29 suites, incluidas las cuatro de SCRUM-22 con HTTP, JWT y PostgreSQL.
- Pasaron la compilación, ESLint para el módulo de Gerencia y `git diff --check`. La verificación se hizo con datos de prueba.

## 8. Pendientes

- [ ] Publicar la rama y revisar el PR.
- [ ] Aplicar la migración como parte del despliegue aprobado.

## 9. Contexto para mantenimiento

`calculadoEn` se actualiza cuando se recalcula un contexto. El historial se registra al cambiar el avance, el estado al 100 % o la fecha de habilitación. Los días anteriores a la primera observación de cada grupo carecen de datos para la tendencia.
