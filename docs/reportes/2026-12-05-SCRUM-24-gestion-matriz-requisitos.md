# SCRUM-24 — Gestión de la matriz de requisitos por minera con versionado

- **Fecha:** 2026-12-05
- **Jira:** [SCRUM-24](https://fabianandrealv852.atlassian.net/browse/SCRUM-24), Sprint 3, Épica E4 - Gerencia y notificaciones (`SCRUM-8`). Responsable: fabian.andre.alv852@gmail.com.
- **Rama:** `feature/SCRUM-24-gestion-matriz-requisitos`
- **Estado:** listo para PR

## 1. Resumen
Se implementó el CRUD completo de mineras (con colores corporativos y tema configurable), cargos, tipos de documento y matriz de requisitos por minera y cargo con versionado inmutable. Cada modificación a la matriz cierra la vigencia de la versión anterior, genera una nueva versión y recalcula automáticamente los estados de los trabajadores afectados en `trabajador_estado_contexto`.

## 2. Criterios de aceptación
| Criterio | Cómo se cumple |
|---|---|
| 1. CRUD de mineras, cargos, tipos de documento y matriz de requisitos | Controlador `MatrizConfigController` con endpoints REST bajo `/api/v1/mineras`, `/api/v1/cargos`, `/api/v1/documentos-tipo` y `/api/v1/matriz-requisitos`. Bloquea borrados si existen referencias activas (`409 Conflict`). |
| 2. Versionado: un cambio crea nueva versión sin romper el histórico | `publicarVersionMatriz`, `actualizarRequisitoMatriz` y `eliminarRequisitoMatriz` cierran `vigenteHasta = ahora` en la versión anterior y crean nuevas filas con `version + 1` y `vigenteDesde = ahora`. `GET /api/v1/matriz-requisitos/historial` expone todas las versiones históricas. |
| 3. Al cambiar la matriz se recalculan los estados | Al publicar, actualizar o quitar requisitos se invoca `RecalculoEstadoService.recalcularPorMatriz(mineraId, cargoId, ahora)`. Además, se corrigió `RecalculoEstadoService.recalcularTrabajador` para evaluar únicamente la versión vigente más reciente de la matriz. |
| 4. Colores y tema por minera configurables | `Minera` soporta `colorPrimario`, `colorSecundario`, `logoUrl` y relación `MineraTema` (`colorHex`, `tipografia`, `modo`: `claro`/`oscuro`) tanto al crear/editar como mediante `PUT /api/v1/mineras/:id/tema`. |

## 3. Archivos
**Nuevos**
| Ruta | Para qué sirve |
|---|---|
| `src/acreditacion/matriz-config/matriz-config.dto.ts` | DTOs y validaciones de entrada (colores hex, categorías, versionado, queries) |
| `src/acreditacion/matriz-config/matriz-config.service.ts` | Lógica de negocio, integridad referencial, versionado y recálculo |
| `src/acreditacion/matriz-config/matriz-config.controller.ts` | Endpoints REST protegidos por `RolesGuard` |
| `src/acreditacion/matriz-config/matriz-config.service.spec.ts` | Pruebas unitarias de CRUD, versionado, historial y disparo de recálculo |
| `src/acreditacion/matriz-config/matriz-config.controller.spec.ts` | Pruebas unitarias de `RolesGuard`, `ValidationPipe` y delegación |
| `docs/reportes/2026-12-05-SCRUM-24-gestion-matriz-requisitos.md` | Este reporte técnico |

**Modificados**
| Ruta | Qué cambió |
|---|---|
| `src/acreditacion/services/recalculo-estado.service.ts` | Filtrado de versión vigente en `recalcularTrabajador` y nuevo método `recalcularPorMatriz` |
| `src/acreditacion/services/recalculo-estado.service.spec.ts` | Prueba unitaria para `recalcularPorMatriz` |
| `src/acreditacion/acreditacion.module.ts` | Registro y exportación de `MatrizConfigController` y `MatrizConfigService` |

## 4. Decisiones de diseño
- **Versionado inmutable en toda mutación de matriz:** Incluso `PATCH /matriz-requisitos/:id` y `DELETE /matriz-requisitos/:id` generan una nueva versión (`version + 1`) en lugar de mutar o borrar la fila original, garantizando trazabilidad histórica para auditorías y reportes pasados.
- **Sin cambios de esquema Prisma:** Se reutilizaron íntegramente `Minera`, `MineraTema`, `Cargo`, `DocumentoTipo` y `MatrizRequisito` definidos en `prisma/schema.prisma`, evitando migraciones innecesarias.
- **Corrección en `RecalculoEstadoService`:** Antes tomaba todas las filas de `MatrizRequisito` sin filtrar vigencia ni versión máxima; ahora usa la misma regla temporal que `MatrizCumplimientoService`.

## 5. Seguridad
- Lectura (`GET`): `RRHH`, `GERENCIA`, `OPERACIONES` y `SUPER_ADMIN` (`403` para `TRABAJADOR`).
- Escritura (`POST`, `PUT`, `PATCH`, `DELETE`): restringida a `RRHH`, `GERENCIA` y `SUPER_ADMIN` (`403` para `OPERACIONES` y `TRABAJADOR`).
- Validación estricta de colores hexadecimales (`#RGB` o `#RRGGBB`) y rechazo de propiedades no declaradas vía `ValidationPipe`.

## 6. Cómo probarlo
```bash
npx eslint "src/**/*.ts"
npm test -- --runInBand
npm run build
```

## 7. Verificación realizada (y sus límites)
- `npx eslint "src/**/*.ts"`: salida `0`.
- `npm run build`: salida `0`.
- `npm test -- --runInBand` (sin `SCRUM17_TEST_DATABASE_URL`): 19 suites aprobadas, 1 suite omitida (`busqueda-trabajadores.postgres.spec.ts`), 206 pruebas aprobadas, 11 omitidas, salida `0`.
- Límite: no se ejecutaron pruebas HTTP end-to-end contra PostgreSQL real para los nuevos endpoints; se validó la lógica y guardas con pruebas unitarias mockeadas. No se tocó Supabase/Render.

## 8. Pendientes y siguientes pasos
- [ ] Revisar y mergear el PR en `main`.
- [ ] Continuar con `SCRUM-22` (Reportes con datos para gráficos para Gerencia).

## 9. Contexto para otras IAs
- `GET /api/v1/matriz-requisitos/historial` debe permanecer declarado antes de rutas parametrizadas con `:id` en `MatrizConfigController`.
- Si se agrega un nuevo requisito individual en el futuro, debe seguir usando `crearNuevaVersionInterna` para no violar el versionado inmutable.
