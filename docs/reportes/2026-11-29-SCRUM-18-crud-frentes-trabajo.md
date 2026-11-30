# SCRUM-18 — CRUD de frentes de trabajo y miembros (fijo/intermitente)

- **Fecha:** 2026-11-29
- **Jira:** SCRUM-18, Sprint 3, Épica Operaciones. Responsable: fabian.andre.alv852@gmail.com.
- **Rama:** `feature/SCRUM-18-crud-frentes-trabajo`
- **Estado:** listo para PR

## 1. Resumen
Se implementó el ciclo de vida completo de frentes de trabajo (`PLANIFICADO`, `ACTIVO`, `CERRADO`) y la gestión de miembros asignados con su rol en frente (`LIDER`, `AYUDANTE`) y tipo de asignación (`FIJO`, `INTERMITENTE`). Se aplicó la regla de negocio que restringe a un único líder por frente de trabajo y se habilitó la visibilidad y auditoría del historial de asignaciones forzadas (overrides).

## 2. Criterios de aceptación
| Criterio | Cómo se cumple |
|---|---|
| 1. CRUD de frentes (`PLANIFICADO`/`ACTIVO`/`CERRADO`) | Endpoints `POST`, `GET`, `PATCH`, `DELETE` en `/api/v1/frentes-trabajo`. Valida fechas, coherencia y bloqueo de borrado si tiene miembros asignados. |
| 2. Gestión de miembros con rol (`LIDER`/`AYUDANTE`) y asignación (`FIJO`/`INTERMITENTE`) | Endpoints para agregar (`POST`), listar (`GET`), actualizar rol/tipo (`PATCH`) y remover (`DELETE`) miembros en `/api/v1/frentes-trabajo/:id/miembros`. |
| 3. Un solo líder por frente (conflicto si ya existe) | Validación tanto en `agregarMiembro` como en `actualizarMiembroFrente`. Lanza `ConflictException` con código `LIDER_YA_EXISTE` si ya hay un líder activo distinto al trabajador evaluado. |
| 4. Historial de overrides visible | Endpoint `GET /api/v1/frentes-trabajo/:id/overrides` que lista trazabilidad de asignaciones forzadas, motivos y usuarios responsables. Además `GET /api/v1/frentes-trabajo/:id` incluye la información detallada de cada miembro. |

## 3. Archivos
**Nuevos**
| Ruta | Para qué sirve |
|---|---|
| `src/operaciones/dto/crear-frente-trabajo.dto.ts` | DTO con validaciones de entrada para creación de frentes de trabajo |
| `src/operaciones/dto/actualizar-frente-trabajo.dto.ts` | DTO con validaciones opcionales para edición de frentes |
| `src/operaciones/dto/filtrar-frentes.dto.ts` | DTO para filtros de búsqueda por minera, estado y rango de fechas |
| `src/operaciones/dto/actualizar-miembro.dto.ts` | DTO para actualizar el rol (`LIDER`/`AYUDANTE`) y tipo (`FIJO`/`INTERMITENTE`) de un miembro |
| `src/operaciones/frentes-trabajo.service.spec.ts` | Pruebas unitarias de servicio para CRUD, reglas de líder y overrides |
| `src/operaciones/frentes-trabajo.controller.spec.ts` | Pruebas unitarias del controlador y delegación con decoradores |
| `docs/reportes/2026-11-29-SCRUM-18-crud-frentes-trabajo.md` | Reporte técnico de la historia SCRUM-18 |

**Modificados**
| Ruta | Qué cambió |
|---|---|
| `src/operaciones/operaciones.service.ts` | Se añadieron métodos de CRUD de frentes, gestión de miembros, regla de líder único e historial de overrides |
| `src/operaciones/operaciones.controller.ts` | Se expusieron los endpoints REST correspondientes protegidos con `RolesGuard` |

## 4. Decisiones de diseño
- **Validación de Líder Único:** Se consulta a nivel de base de datos antes de persistir la asignación o actualización. Si un miembro ya es líder o el trabajador actual es el mismo, se permite la idempotencia; de lo contrario se arroja `ConflictException`.
- **Integridad Referencial al Eliminar Frentes:** Si un frente tiene miembros asignados, no se borra silenciosamente; se lanza un `ConflictException` instruyendo la reasignación o desvinculación previa para garantizar consistencia.
- **Transaccionalidad en Overrides:** La creación con override persiste atómicamente el miembro del frente y el registro en `auditoriaLog`.

## 5. Seguridad
- Rutas de lectura (`GET`): Accesibles por roles `OPERACIONES`, `RRHH`, `GERENCIA` y `SUPER_ADMIN`.
- Rutas de mutación (`POST`, `PATCH`, `DELETE`): Restringidas a `OPERACIONES`, `GERENCIA` y `SUPER_ADMIN`.
- Protegido por `RolesGuard`.

## 6. Cómo probarlo
```bash
# Ejecutar suite de pruebas de operaciones
npm test -- src/operaciones/

# Ejecutar suite completa
npm test

# Ejecutar build
npm run build
```

## 7. Verificación realizada (y sus límites)
- **Suite de pruebas de operaciones:** 4 suites / 57 tests ejecutados y aprobados (100% verde).
- **Suite completa del proyecto:** 15 suites / 172 tests ejecutados y aprobados (100% verde).
- **Compilación NestJS:** `npm run build` finalizado con código de salida 0 sin advertencias de tipo.

## 8. Pendientes y siguientes pasos
- [ ] Integración con la interfaz web / front-end en el módulo de operaciones.
- [ ] Notificaciones push cuando un miembro es reasignado o removido.

## 9. Contexto para otras IAs
- Los modelos de base de datos son `FrenteTrabajo` y `FrenteTrabajoMiembro`. El campo de identidad del trabajador en el schema Prisma es `dni` (no `tipoDocumento`/`numeroDocumento`).
- Toda asignación forzada por override genera un log en `auditoriaLog` con acción `OVERRIDE_ASIGNACION`.
