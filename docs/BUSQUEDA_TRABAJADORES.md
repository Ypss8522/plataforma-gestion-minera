# Búsqueda de trabajadores por apellido

`GET /api/v1/trabajadores/buscar?apellido=per&pagina=1&limite=25`

Requiere un JWT con rol `RRHH` o `SUPER_ADMIN`. Los demás roles reciben `403`. La consulta establece el contexto RLS del usuario antes de acceder a los datos.

| Parámetro | Formato |
|---|---|
| `apellido` | Obligatorio. Fragmento de hasta 120 caracteres con al menos una letra. Se recortan los espacios de los extremos. La comparación ignora mayúsculas y tildes. `%` y `_` se buscan literalmente. |
| `pagina` | Entero desde 1. Por defecto `1`. |
| `limite` | Entero entre 1 y 100. Por defecto `25`. |
| `incluirInactivos` | `true` o `false`. Por defecto `false`, lo que excluye solo a los trabajadores con estado `INACTIVO`. |

La respuesta incluye `trabajadores`, `total`, `pagina` y `limite`. Cada trabajador contiene `id`, `nombres`, `apellidos`, `estadoGeneral`, `peorEstado`, `documentosAmarillos`, `documentosRojos` y `cargos` (nombres de tags únicos). El orden es por apellidos, nombres e ID. Una página fuera de rango devuelve `trabajadores: []` y conserva el `total` de coincidencias.

El peor estado sigue `ROJO > AMARILLO > VERDE`. Para un trabajador sin documentos, `peorEstado` es `null` y ambos conteos son `0`. Se cuenta cada documento registrado con su estado guardado, incluidas las versiones anteriores que sigan en la tabla. El semáforo refleja la última actualización en la base de datos y se calcula con independencia de la habilitación por minera y cargo. La respuesta omite el DNI y los datos de contacto.
