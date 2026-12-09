# SCRUM-21 — Validación de escoltas y gestión de convoyes

Rama `feat/SCRUM-21-validacion-escoltas-convoyes`, sobre `14a20ae` de main con SCRUM-19 integrado. Se consultaron SCRUM-18, SCRUM-19, SCRUM-20 y los criterios de [SCRUM-21](https://fabianandrealv852.atlassian.net/browse/SCRUM-21).

## Decisiones

- Se reutilizan Convoy y ConvoyMiembro de la migración inicial. Toda alta en un convoy pasa la validación de escolta. El modelo registra la asignación de un trabajador al convoy y carece de un atributo que distinga escolta, conductor u otra función. Dependencias nuevas y migraciones requeridas: cero.
- Se eligió bloqueo duro para los tres roles autorizados. Jira exige rechazar la asignación. Un operador puede regularizar la acreditación y reintentar. La excepción con motivo de SCRUM-19 es propia de los frentes.
- El indicador es_100_porciento es un resultado del recálculo por minera y cargo. Para el alta se comprueba la evidencia vigente en el momento de la solicitud, con el umbral fijo de Jira. El validador de SCRUM-19 ya resuelve cargos, versión vigente, requisitos obligatorios y la mejor evidencia disponible por tipo. Se le pasa el rango de hoy al día 30, inclusivo. Una matriz vacía impide certificar el 100 %, en consonancia con calcularAvanceContexto.
- Crear y listar convoyes, consultar, agregar y retirar miembros se ejecutan dentro de withRlsContext(). La validación y el alta comparten transacción. El servicio bloquea la fila del convoy antes de comprobar la membresía para evitar altas duplicadas concurrentes por esta API. Las respuestas de asignación exponen identificadores y fecha. El servicio no registra datos personales.

## Archivos

| Ruta | Cambio |
|---|---|
| src/operaciones/convoyes.controller.ts | Rutas, roles y validación de entradas. |
| src/operaciones/convoyes.service.ts | Gestión de convoyes, membresías y rechazo con detalle documental. |
| src/operaciones/operaciones.module.ts | Registro del controlador y servicio. |
| src/operaciones/vencimientos-programacion.service.ts | Opción para exigir requisitos obligatorios al validar escoltas. |
| src/operaciones/vencimientos-programacion.service.spec.ts | Matriz sin requisitos obligatorios para escoltas. |
| src/operaciones/convoyes.postgres.spec.ts | Pruebas HTTP con JWT y PostgreSQL. |
| .github/workflows/ci.yml | Habilita la suite con SCRUM21_TEST_DATABASE_URL. |
| docs/CONVOYES.md | Contrato de la API y semántica del bloqueo. |

## Pruebas

La suite HTTP crea un convoy y prueba el listado por los tres roles autorizados, y el 403 en las cinco rutas para RRHH y TRABAJADOR. Verifica el 409 para vencido, a 12 días y a 30 días, aun con semáforo y contexto guardados en verde. Comprueba faltantes con fecha null, cargo indeterminado y rechazo de un intento de override de SUPER_ADMIN. A 31 días y con una renovación válida se permite el alta. Dos solicitudes simultáneas producen una asignación y un conflicto. Se verifica el listado y la baja del miembro.

Para reproducir, usar una base PostgreSQL de pruebas con el esquema del proyecto y configurar SCRUM21_TEST_DATABASE_URL antes de ejecutar `npm test -- --runInBand convoyes.postgres`. La suite usa registros sintéticos y limpia sus filas.

## Pendientes

- SCRUM-29 permitirá identificar el reemplazo documental explícito. Mientras tanto, dos cargas del mismo tipo se evalúan como alternativas.
- La validación se realiza al asignar. La vigilancia posterior y una eventual distinción de roles dentro del convoy requieren definición de Operaciones.
- Las pruebas locales usaron PostgreSQL 16 temporal con el esquema creado desde Prisma. La ejecución en GitHub Actions y las políticas efectivas de staging quedan por verificar.

## Impacto en otros equipos

Operaciones dispone de cinco rutas nuevas y puede presentar en la UI la lista completa de tipos problemáticos. Para los faltantes la fecha es null. Acreditación comparte el servicio de SCRUM-19 y las utilidades de matriz y evidencia con la validación de convoyes. Los contratos de frentes y del reporte de déficit se conservan.

## Verificación local

Lint y build aprobados. Jest con las tres suites PostgreSQL habilitadas aprobó **273 pruebas en 26 suites**, con **87,54 % de cobertura global de líneas**.

## Revisión de CI

La suite HTTP usa su propia clave de JWT mediante el proveedor de configuración de prueba. Esto evita que la variable JWT_SECRET de CI sustituya la clave con la que se firman los tokens de la suite. El ajuste está cubierto por la ejecución conjunta de PostgreSQL realizada en la revisión de SCRUM-23.
