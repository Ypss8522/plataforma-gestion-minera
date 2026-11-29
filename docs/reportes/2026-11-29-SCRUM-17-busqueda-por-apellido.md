# SCRUM-17 — Búsqueda por apellido con alertas de vencimiento

- **Fecha** 2026-11-29
- **Jira** [SCRUM-17](https://fabianandrealv852.atlassian.net/browse/SCRUM-17), Sprint 2, Acreditación
- **Rama** `feat/SCRUM-17-busqueda-por-apellido`
- **Base** `7d84715`, rama publicada de SCRUM-16. Al crear esta rama, `origin/main` aún no contenía SCRUM-16.

## Resumen

El endpoint `GET /api/v1/trabajadores/buscar` permite buscar por fragmento de apellido y muestra alertas de vencimiento junto a los cargos. Excluye `INACTIVO` de forma predeterminada y permite incluir ese estado. El contrato completo está en la [guía de búsqueda](../BUSQUEDA_TRABAJADORES.md).

## Estado de los datos y decisiones

- El worker de SCRUM-10 guarda el color actual de cada documento en `documento.estado_semaforo`. `trabajador_estado_contexto` contiene avance y habilitación por minera y cargo. La búsqueda usa los colores persistidos y no lee ni recalcula fechas de vencimiento.
- PostgreSQL filtra por una subcadena literal aplicando normalización Unicode NFD, eliminación de marcas combinantes de uso latino y minúsculas a ambos lados. Ordena y pagina antes de agregar documentos y cargos. La página y el total se calculan en una consulta parametrizada dentro de `withRlsContext()`. [Funciones de texto de PostgreSQL](https://www.postgresql.org/docs/15/functions-string.html)
- El peor color se calcula sobre los documentos visibles con prioridad `ROJO > AMARILLO > VERDE`. Sin documentos se devuelve `null` y conteos en cero. Cada fila de documento cuenta, incluidas las versiones anteriores que sigan almacenadas. Se reutiliza la normalización de tags de SCRUM-16 para deduplicar cargos sin perder el nombre visible.
- El controlador conserva `RolesGuard` con `RRHH` y `SUPER_ADMIN`, de acuerdo con el caso de uso de RRHH y los permisos del módulo. La ruta omite el DNI y el teléfono y no registra la búsqueda ni los datos de trabajadores en logs de aplicación.

## Dependencias e índices

No se agregaron dependencias npm, migraciones, columnas ni extensiones. La comparación usa funciones nativas de PostgreSQL en UTF-8. El B-tree actual de `apellidos` no resuelve una búsqueda de subcadena con normalización. Un B-tree en una columna normalizada serviría para igualdad o prefijos. Para subcadenas con un volumen mayor, se puede evaluar un GIN `pg_trgm` sobre texto normalizado y una búsqueda `LIKE` literal con escape de comodines. Los términos cortos aprovechan poco un índice por trigramas. [Soporte de índices de PostgreSQL](https://www.postgresql.org/docs/15/pgtrgm.html#PGTRGM-INDEX)

Se comparó la necesidad de un índice nuevo con el plan y el tiempo real de la consulta, registrados en la sección de medición. Los índices vigentes de documentos y de la relación de tags sirven para agregar únicamente la página solicitada.

## Pruebas

| Cobertura | Verificación |
|---|---|
| Coincidencia de apellido | Suite PostgreSQL con términos en mayúsculas, minúsculas, tildes compuestas y descompuestas, subcadenas y `%` o `_` literales. |
| Paginación y estado | Suite PostgreSQL con orden determinista, total de coincidencias, página fuera de rango, filtro de inactivos y permanencia de `BLOQUEADO_TRANSPORTE`. |
| Alertas y cargos | Suite PostgreSQL con prioridad de los tres colores, conteos separados, ausencia de documentos, cargos sin duplicados y verificación de que el DNI y el teléfono se omiten. Los documentos vencen en 2099 para comprobar que se respetan los colores ya guardados. |
| Autorización | `trabajadores.controller.spec.ts` ejecuta `RolesGuard` y verifica el `403` para OPERACIONES, GERENCIA y TRABAJADOR. Comprueba también los valores predeterminados y el rechazo `400` de parámetros inválidos. |

CI activa `busqueda-trabajadores.postgres.spec.ts` con `SCRUM17_TEST_DATABASE_URL` apuntando al servicio PostgreSQL 15 del workflow, después de aplicar las migraciones. Para reproducirla localmente, apunta esa variable exclusivamente a una base de pruebas con migraciones aplicadas y ejecuta `npm test -- --runInBand`. Sin la variable se omite esa suite. En la medición local se verificaron además los códigos HTTP de los tres roles denegados con JWT firmado, RLS habilitado y `minera_app` sin bypass. También se confirmó `200` para SUPER_ADMIN y `401` sin token.

## Pendientes y límites

- La medición se hizo en localhost con datos ficticios y solicitudes secuenciales. Queda por medir la latencia y concurrencia en el entorno de destino. El presupuesto de 500 ms no se usa como aserción de CI.
- La búsqueda muestra el estado de la última actualización del documento. La frecuencia del worker y la reconciliación de documentos anteriores conservan el alcance de sus respectivas historias.
- La consulta excluye datos personales de los logs de aplicación. Queda por verificar que el entorno de destino omita los parámetros sensibles de la URL en sus registros de acceso.
- La suite de CI comprueba la consulta con el usuario de su base de prueba. La prueba HTTP con un rol sin bypass de RLS se ejecutó en la base temporal local. No se aplicaron migraciones en Supabase.

## Impacto en otros equipos

- **Operaciones.** La búsqueda por competencia conserva sus filtros por tag, minera y habilitación. La nueva ruta es de Acreditación y devuelve únicamente los colores guardados, sin modificar tags ni estados.
- **SCRUM-28.** La lectura pasa por `withRlsContext()` con el JWT de RRHH o SUPER_ADMIN. Al endurecer las políticas, ambos roles necesitan acceso de lectura a `trabajador` y `documento` para mantener la búsqueda. La nueva ruta no altera el worker ni las políticas de RLS. [SCRUM-28](https://fabianandrealv852.atlassian.net/browse/SCRUM-28)

## Medición con 600 trabajadores

PostgreSQL 16 temporal en localhost con RLS activo y JWT de RRHH. Se sembraron 600 trabajadores ficticios, incluidos 30 inactivos, 6 000 documentos con colores persistidos y 1 800 vínculos con tags. Se actualizaron las estadísticas con `ANALYZE` y se midió el tiempo desde la solicitud HTTP hasta la lectura del JSON. Cada perfil tuvo 30 solicitudes secuenciales después de la primera solicitud amplia.

| Perfil | Coincidencias | Tamaño de página | p50 | p95 | Máximo |
|---|---:|---:|---:|---:|---:|
| Fragmento de una letra | 570 | 100 | 17,64 ms | 22,11 ms | 22,70 ms |
| Apellido sin tilde | 190 | 25 | 8,65 ms | 16,15 ms | 16,42 ms |

La primera solicitud amplia tardó **75,91 ms**. En `EXPLAIN (ANALYZE)` la consulta amplia tardó **17,602 ms**. PostgreSQL recorrió `trabajador` secuencialmente y usó `documento_trabajador_id_idx` y `trabajador_tag_trabajador_id_tag_id_key` para las relaciones. Con ese resultado se conserva el esquema actual para el volumen de 600 trabajadores.

## Resultados finales

| Comando | Resultado local |
|---|---|
| `npm run lint` | Correcto. |
| `npm run build` | Correcto. |
| `npm test -- --runInBand` con PostgreSQL temporal | 14 suites y 156 pruebas aprobadas. |
