# SCRUM-19 — Alertas de vencimiento al programar personal

- **Jira** [SCRUM-19](https://fabianandrealv852.atlassian.net/browse/SCRUM-19), Sprint 3. Responsable según Jira, Aarón Quiñonez.
- **Rama** `feat/SCRUM-19-alerta-vencimiento-programacion`
- **Base** `a4013f5`, con frentes y miembros de [SCRUM-18](https://fabianandrealv852.atlassian.net/browse/SCRUM-18), requisitos de frente de SCRUM-20 y configuración de matrices de SCRUM-24.

## Resumen y criterios de aceptación

| Criterio | Implementación |
|---|---|
| Validar vencimientos al agregar un miembro | `VencimientosProgramacionService` recibe trabajador, minera y fechas. La ruta existente de alta la invoca antes de escribir. |
| Mostrar las fechas problemáticas | El `409` y la confirmación incluyen un detalle con `requiereOverride`, `documentosBloqueantes` y `documentosFaltantes`. Los días se cuentan desde el inicio del frente. |
| Permitir override auditado | `OPERACIONES`, `GERENCIA` y `SUPER_ADMIN` requieren motivo. Se conserva `OVERRIDE_ASIGNACION` y la inscripción se confirma junto con la auditoría dentro de `withRlsContext()`. |

## Decisiones

- Se reutiliza la selección de vigencia y versión de SCRUM-14 para los requisitos de cada cargo y la prioridad de evidencia de SCRUM-17 para distinguir la mejor carga por tipo. La alerta usa las fechas de emisión y vencimiento. Los colores persistidos pueden estar desactualizados.
- Frente y miembro carecen de `cargoId` de acreditación. Se toma la unión de tipos obligatorios de los cargos de sus contextos en la minera y los cargos que coinciden con sus tags. Para cada cargo se usa la versión vigente al inicio del frente. `LIDER` y `AYUDANTE` siguen siendo roles del frente.
- Sin contextos ni tags coincidentes, el alta devuelve `409 CARGO_NO_DETERMINADO` con `requiereOverride: true` y las listas de documentos vacías. Se evita consultar la matriz y atribuir al trabajador requisitos de otros cargos. Se puede regularizar el cargo o aplicar el mecanismo existente de RN-04, que exige un motivo y audita el código `CARGO_NO_DETERMINADO` con la asignación.
- Los extremos se incluyen por día UTC. Con fin abierto se valida el inicio. Una evidencia emitida después del inicio no cubre el periodo completo. Un tipo con renovación disponible al inicio y con vencimiento posterior al fin deja de generar una alerta. Un tipo obligatorio sin evidencia utilizable figura como faltante, sin fecha estimada.
- RN-04 conserva el bloqueo por falta de habilitación contextual. Un vencimiento en el rango puede bloquear aun si el estado contextual indica 100 %. Los accesos y la escritura de auditoría del alta se realizan en la misma transacción RLS. La implementación no registra apellidos, DNI ni archivos en logs.
- Se reutilizaron el esquema de Operaciones y los índices existentes. Se necesitan cero migraciones y cero dependencias nuevas.

## Archivos y pruebas

| Archivo | Uso |
|---|---|
| `src/operaciones/vencimientos-programacion.service.ts` | Validación independiente del frente y selección de evidencia. |
| `src/operaciones/operaciones.service.ts`, `src/operaciones/operaciones.module.ts` | Integración con el alta y auditoría de RN-04. |
| `src/acreditacion/utils/matriz-vigente.util.ts`, `src/acreditacion/matriz-cumplimiento.service.ts` | Selección compartida de requisitos vigentes con SCRUM-14. |
| `src/operaciones/vencimientos-programacion.service.spec.ts` | Vigente, vencimiento dentro y en los extremos, vencido, renovación, faltantes, tipos opcionales, cargos y versiones, rango inválido y sin fecha fin. También verifica que un trabajador sin contexto ni tag coincidente requiera override sin consultar requisitos ni documentos. |
| `src/operaciones/operaciones.service.spec.ts` | Habilitación contextual, roles permitidos y denegados, motivo, auditoría y errores de escritura. |
| `src/operaciones/programacion-vencimientos.postgres.spec.ts`, `.github/workflows/ci.yml` | Pruebas con PostgreSQL del 409 con fecha incluida, la renovación que permite asignar y el cargo no determinado. Verifican la persistencia de la asignación y de la auditoría tras el override, incluido su código en el caso sin cargo. CI activa esta suite con `SCRUM19_TEST_DATABASE_URL`. |
| `docs/ALERTA_VENCIMIENTO_PROGRAMACION.md` | Contrato, fechas, ejemplo del detalle y override. |

La prueba PostgreSQL usa datos ficticios y limpia sus filas al terminar. Para reproducirla, usa una base temporal con el esquema local y ejecuta `SCRUM19_TEST_DATABASE_URL=<URL_DE_PRUEBAS> npm test -- --runInBand`. Para probar la ruta manualmente, usa el contrato de la [guía](../ALERTA_VENCIMIENTO_PROGRAMACION.md).

## Pendientes y coordinación

- [SCRUM-29](https://fabianandrealv852.atlassian.net/browse/SCRUM-29) registrará explícitamente qué documento reemplaza a cuál. Hasta entonces, cargas distintas del mismo tipo se consideran alternativas bajo la regla de mejor evidencia.
- Las modificaciones de fechas de un frente ya programado y los cambios de versión de matriz dentro del rango no disparan una revalidación. Se verifica al agregar un miembro, con la matriz vigente al inicio.
- Persistir un `cargoId` opcional en `FrenteTrabajoMiembro` requiere una columna y una migración de Operaciones. El recálculo puede haber creado contextos a partir de las matrices de una minera y el esquema actual carece de una marca de origen para distinguirlos de otros contextos.
- Para la revisión de Operaciones, los puntos de integración son `operaciones.service.ts`, `operaciones.module.ts` y la selección de matriz vigente que comparte SCRUM-14.
- [SCRUM-21](https://fabianandrealv852.atlassian.net/browse/SCRUM-21) debe mantener la validación específica para escoltas y convoyes. Los requisitos por tag del reporte de déficit de SCRUM-20 siguen separados de la matriz de acreditación.

## Verificación local

- `npm run build`, `./node_modules/.bin/tsc --noEmit`, `npm run lint` y `git diff --check` pasaron.
- `npm test -- --runInBand --coverage --coverageReporters=text-summary`, con ambas suites PostgreSQL habilitadas, aprobó **260 pruebas en 25 suites** sobre la base que incluye SCRUM-24. Cobertura global de líneas **86,59 %**. El esquema de PostgreSQL 16 temporal se creó desde Prisma, sin aplicar archivos de migración.
- En una prueba HTTP separada con las políticas RLS del repositorio, la API conectada como `minera_app` con `NOBYPASSRLS` emitió un JWT para un usuario local de `OPERACIONES`. Con ese token se verificaron el `409` por vencimiento dentro del frente, el `201` por renovación, el `409 CARGO_NO_DETERMINADO` y el `201` con override y auditoría persistida.
- La suite de CI usa el usuario de su base temporal. La prueba HTTP con `minera_app` fue local. Queda pendiente verificar la configuración efectiva de RLS de Supabase con un token de staging.
