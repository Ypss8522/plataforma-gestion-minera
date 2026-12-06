# SCRUM-20 — Reporte de déficit por rol en frentes de trabajo

- **Fecha:** 2026-12-05
- **Jira:** [SCRUM-20](https://fabianandrealv852.atlassian.net/browse/SCRUM-20), Sprint 3, Épica E3 - Operaciones y programación (`SCRUM-7`). Responsable: fabian.andre.alv852@gmail.com.
- **Rama:** `feature/SCRUM-20-reporte-deficit-rol-frente`
- **Estado:** listo para PR

## 1. Resumen
Se añadió la definición de requerimientos de dotación por rol y/o tag operativo en cada frente de trabajo (`FrenteTrabajoRequerimiento`) junto con los endpoints de reporte de déficit individual y consolidado. Por defecto, el cálculo contabiliza únicamente al personal activo habilitado al 100% en la minera del frente, permitiendo opcionalmente incluir personal con override o sin el 100% mediante `?soloAl100=false`.

## 2. Criterios de aceptación
| Criterio | Cómo se cumple |
|---|---|
| 1. Define requerimiento por rol/tag en el frente | Modelo `FrenteTrabajoRequerimiento` con `tagId` opcional, `rolEnFrente` (`LIDER`/`AYUDANTE`) opcional y `cantidadRequerida` (>= 1), exigiendo al menos uno de `tagId` o `rolEnFrente` y unicidad por `(frenteTrabajoId, tagId, rolEnFrente)`. Endpoints CRUD en `/api/v1/frentes-trabajo/:id/requerimientos`. |
| 2. Muestra requerido, asignado y déficit | Endpoints `GET /api/v1/frentes-trabajo/:id/reporte-deficit` y `GET /api/v1/frentes-trabajo/reporte-deficit`. Cada fila expone `requerido`, `asignado`, `asignadoTotal`, `asignadoAl100`, `asignadoNo100`, `deficit`, `excedente` y `cumplido`, además de totales en `resumen` y `resumenGlobal`. |
| 3. Cuenta solo personal al 100% por defecto | `ReporteDeficitQueryDto.soloAl100` toma `true` como valor por defecto. Evalúa `trabajador.estadoGeneral === 'ACTIVO'` y `es100Porciento === true` en `trabajador_estado_contexto` para `frente.mineraId` (priorizando el cargo homónimo del tag si existe). |

## 3. Archivos
**Nuevos**
| Ruta | Para qué sirve |
|---|---|
| `prisma/migrations/20261206004651_scrum_20_frente_requerimientos/migration.sql` | Crea tabla `frente_trabajo_requerimiento` con llaves foráneas e índices |
| `src/operaciones/dto/crear-requerimiento-frente.dto.ts` | DTO para definir requerimiento por `tagId`, `rolEnFrente` y `cantidadRequerida` |
| `src/operaciones/dto/actualizar-requerimiento-frente.dto.ts` | DTO para actualizar criterios o cantidad de un requerimiento |
| `src/operaciones/dto/reporte-deficit-query.dto.ts` | DTO de query para `soloAl100` (default `true`), `mineraId` y `estado` |
| `src/operaciones/utils/deficit-frente.util.ts` | Funciones puras de evaluación al 100% y cálculo de déficit por frente y global |
| `src/operaciones/utils/deficit-frente.util.spec.ts` | Pruebas unitarias de lógica de déficit, excedentes, cargos y `soloAl100` |
| `src/operaciones/deficit-frente.service.spec.ts` | Pruebas unitarias de servicio para CRUD de requerimientos y reportes |
| `src/operaciones/deficit-frente.controller.spec.ts` | Pruebas unitarias de rutas, `ValidationPipe` y `RolesGuard` |
| `docs/reportes/2026-12-05-SCRUM-20-reporte-deficit-rol-frente.md` | Este reporte técnico |

**Modificados**
| Ruta | Qué cambió |
|---|---|
| `prisma/schema.prisma` | Se añadió `model FrenteTrabajoRequerimiento` y relaciones en `Tag` y `FrenteTrabajo` |
| `src/operaciones/operaciones.service.ts` | Se agregaron métodos CRUD de requerimientos, reportes de déficit e inclusión de `requerimientos` en `obtenerFrenteTrabajo` |
| `src/operaciones/operaciones.controller.ts` | Se expusieron rutas de requerimientos y reporte de déficit (ubicando `frentes-trabajo/reporte-deficit` antes de `frentes-trabajo/:id`) |

## 4. Decisiones de diseño
- **Soporte conjunto de `tagId` y `rolEnFrente`:** En el dominio del proyecto los oficios operativos se modelan en `Tag` (ej. Mecánico, Supervisor, Electricista) mientras que la jerarquía dentro del frente se modela en `RolEnFrente` (`LIDER`, `AYUDANTE`). Permitir definir requerimientos por `tagId`, por `rolEnFrente` o por la combinación de ambos cubre todos los casos de uso y es fácil de ajustar en el DTO si se quisiera restringir.
- **Unicidad controlada en servicio + BD:** PostgreSQL 15 distingue `NULL` en índices únicos estándar cuando uno de los campos (`tagId` o `rolEnFrente`) es nulo. Se conservó el `@@unique` estándar de Prisma para no generar drift en `migrate dev` y se valida unicidad explícita en `OperacionesService.asegurarRequerimientoNoDuplicado`.
- **Déficit calculado por requerimiento sin compensación cruzada:** Un excedente en un rol (ej. Mecánicos) no reduce el déficit en otro rol faltante (ej. Electricistas); `totalDeficit` suma los déficits individuales.
- **Evaluación al 100% contextualizada por minera y cargo:** Si el tag del requerimiento coincide con un `Cargo` presente en `estadosContexto` de la minera, se exige `es100Porciento === true` en ese cargo; en caso contrario basta tener al menos un contexto al 100% en esa minera (y `estadoGeneral === 'ACTIVO'`).

## 5. Seguridad
- Lectura de requerimientos y reportes (`GET`): roles `OPERACIONES`, `RRHH`, `GERENCIA` y `SUPER_ADMIN`. Se deniega `403` a `TRABAJADOR`.
- Creación, edición y eliminación de requerimientos (`POST`, `PATCH`, `DELETE`): restringidos a `OPERACIONES`, `GERENCIA` y `SUPER_ADMIN` (`403` para `RRHH` y `TRABAJADOR`).
- No se modificaron tablas con RLS (`documento`, `trabajador`, `trabajador_estado_contexto`). `OperacionesService` mantiene el acceso directo actual con `PrismaService` a la espera de `SCRUM-28`.

## 6. Cómo probarlo
```bash
# Aplicar migración y regenerar cliente Prisma
npx prisma generate
npx prisma migrate deploy

# Lint, pruebas y compilación
npx eslint "src/**/*.ts"
npm test -- src/operaciones/
npm test -- --runInBand
npm run build
```

## 7. Verificación realizada (y sus límites)
- `npx prisma migrate dev --name scrum_20_frente_requerimientos` contra PostgreSQL local (Docker): aplicado y cliente Prisma v5.22.0 regenerado sin errores.
- `npx eslint "src/**/*.ts"`: salida `0` (sin errores de lint).
- `npm run build`: salida `0` (`nest build` sin errores TypeScript).
- `npm test -- src/operaciones/`: 7 suites aprobadas, 81 pruebas aprobadas.
- `npm test -- --runInBand` (sin `SCRUM17_TEST_DATABASE_URL`): 20 suites aprobadas, 1 suite omitida (`busqueda-trabajadores.postgres.spec.ts`), 211 pruebas aprobadas, 11 omitidas, salida `0`.
- Límite: no se ejecutó una prueba HTTP end-to-end contra Postgres real para los nuevos endpoints de `SCRUM-20`; la lógica y autorización están cubiertas con mocks de Prisma y `ValidationPipe`/`RolesGuard` en pruebas unitarias. No se aplicaron migraciones en Supabase/Render.

## 8. Pendientes y siguientes pasos
- [ ] Revisar y mergear el PR en `main`.
- [ ] Aplicar migraciones pendientes en Render/Supabase (`prisma migrate deploy`) tras el merge.
- [ ] Incorporar contexto RLS de operaciones en `SCRUM-28`.

## 9. Contexto para otras IAs
- En `OperacionesController`, `GET frentes-trabajo/reporte-deficit` debe permanecer declarado **antes** de `GET frentes-trabajo/:id` para evitar colisión de rutas en Express.
- Para consultas con `?soloAl100=false`, usar el transformador booleano explícito en `ReporteDeficitQueryDto`, ya que `ValidationPipe` tiene `transform: true`.
