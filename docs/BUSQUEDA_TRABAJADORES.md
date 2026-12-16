# Búsqueda de trabajadores por apellido

`GET /api/v1/trabajadores/buscar?apellido=per&pagina=1&limite=25`

Requiere un JWT con rol `RRHH` o `SUPER_ADMIN`. Los demás roles autenticados reciben `403`. La consulta establece el contexto RLS del usuario antes de acceder a los datos. Jira identifica a RRHH como usuario de la historia. El superadministrador tiene acceso por la política de roles del módulo. [SCRUM-17](https://fabianandrealv852.atlassian.net/browse/SCRUM-17)

| Parámetro | Formato |
|---|---|
| `apellido` | Obligatorio. Fragmento de hasta 120 caracteres con al menos una letra. Se recortan los espacios de los extremos. La comparación ignora mayúsculas y tildes. `%` y `_` se buscan literalmente. |
| `pagina` | Entero desde 1. Por defecto `1`. |
| `limite` | Entero entre 1 y 100. Por defecto `25`. |
| `incluirInactivos` | `true` o `false`. Por defecto `false`, lo que excluye solo a los trabajadores con estado `INACTIVO`. |

La respuesta incluye `trabajadores`, `total`, `pagina` y `limite`. Cada trabajador contiene `id`, `nombres`, `apellidos`, `estadoGeneral`, `peorEstado`, `documentosAmarillos`, `documentosRojos`, `estadoActualizadoEn` y `cargos` (nombres de tags únicos). El orden es por apellidos, nombres e ID. Una página fuera de rango devuelve `trabajadores: []` y conserva el `total` de coincidencias.

Para cada trabajador, la consulta agrupa por `documentoTipoId` y conserva el mejor color guardado de cada tipo, con prioridad `VERDE > AMARILLO > ROJO`. `documentosAmarillos` y `documentosRojos` cuentan tipos cuyo mejor color es amarillo o rojo. Después `peorEstado` aplica `ROJO > AMARILLO > VERDE` entre esos tipos. Una licencia roja y otra verde del mismo tipo cuentan como una sola evidencia verde. Para un trabajador sin documentos, `peorEstado` es `null` y ambos conteos son `0`.

El agrupamiento trata todas las cargas de un mismo tipo como evidencia equivalente. Cada curso o certificado que deba evaluarse de forma independiente necesita su propio `documentoTipoId`. La búsqueda usa colores persistidos y comparte su prioridad con la matriz, que calcula el color a partir de las fechas. Los resultados pueden diferir si el semáforo persistido está desactualizado.

En la ficha de acreditación, «Documento anterior» permite indicar qué carga sustituye una renovación. Solo puede elegirse un documento del mismo trabajador y tipo que todavía no tenga sucesor. Se admiten documentos independientes del mismo tipo. Los registros anteriores a la migración permanecen sin vínculo, porque sus fechas no permiten identificar con certeza qué carga sustituyó a otra. RR. HH. puede revisar esos casos al registrar la próxima renovación. La búsqueda, la matriz y la PWA excluyen los documentos con sucesor. [SCRUM-29](https://fabianandrealv852.atlassian.net/browse/SCRUM-29)

`peorEstado` no refleja requisitos `FALTANTE`. Un trabajador con documentos en verde todavía puede tener requisitos sin cubrir. Para conocer esos faltantes, consulta `GET /api/v1/matriz-cumplimiento` con `trabajadorId`, `mineraId` y `cargoId`.

En la búsqueda, `estadoActualizadoEn` es la fecha más antigua entre todos los documentos visibles del trabajador, expresada en ISO 8601 UTC. Incluye las cargas anteriores aunque para el color se elija otra evidencia del mismo tipo. Si algún documento tiene fecha desconocida o el trabajador carece de documentos, el resultado es `null`. El panel muestra la fecha y hora de Lima o «Sin fecha». [SCRUM-30](https://fabianandrealv852.atlassian.net/browse/SCRUM-30)

Cada documento nuevo recibe una fecha al guardar el color inicial. El worker registra la fecha cuando el color cambia. Si un documento anterior carece de fecha, la registra en la primera verificación, aunque el color coincida. Un recálculo posterior que conserva el mismo color mantiene la fecha guardada. `TrabajadorEstadoContexto.calculadoEn` corresponde al cálculo de acreditación por minera y cargo. La respuesta omite el DNI y los datos de contacto.
