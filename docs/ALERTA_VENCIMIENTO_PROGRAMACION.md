# Alertas de vencimiento al programar personal

`POST /api/v1/frentes-trabajo/:id/miembros` conserva los campos `trabajadorId`, `rolEnFrente`, `tipoAsignacion`, `forzarOverride` y `overrideMotivo`. Requiere JWT de `OPERACIONES`, `GERENCIA` o `SUPER_ADMIN`.

El servicio valida los tipos de documento obligatorios de la matriz de la minera del frente. Usa la versión vigente al inicio, por cada cargo de acreditación del trabajador. Los cargos se determinan por sus contextos en esa minera y por coincidencias de nombres con sus tags. `LIDER` y `AYUDANTE` describen la función en el frente.

El rango comprende los días de inicio y fin en UTC, incluidos ambos extremos. Para un frente sin fecha fin solo se evalúa el día de inicio. Se usan las fechas de vencimiento. Una fecha anterior al inicio se marca `ROJO`; una fecha entre inicio y fin se marca `AMARILLO`. Por tipo se elige la mejor evidencia disponible al inicio. Una renovación que cubre el rango descarta la alerta de ese tipo. Un tipo obligatorio sin evidencia utilizable figura entre los faltantes.

## Respuesta de bloqueo

Si hay vencimientos, faltantes o el trabajador carece de habilitación al 100 % para la minera, la API devuelve `409` con `error.code = TRABAJADOR_NO_DISPONIBLE`. `error.detalle` incluye `requiereOverride`, `documentosBloqueantes` y `documentosFaltantes`. Cada alerta incluye el nombre e ID del tipo, `fechaVencimiento`, `estado` y `diasDiferencia`. Los días se cuentan desde el inicio del frente. Un valor negativo indica que el documento ya estaba vencido al inicio.

Si el trabajador carece de contextos en la minera y de tags que coincidan con un cargo, la API devuelve `409` con `error.code = CARGO_NO_DETERMINADO`. `error.detalle` lleva `codigo: "CARGO_NO_DETERMINADO"`, `requiereOverride: true` y ambas listas vacías porque se omite la validación documental en ese caso. Se puede regularizar el cargo del trabajador y reintentar, o autorizar una asignación excepcional con el override de RN-04.

```json
{
  "requiereOverride": true,
  "documentosBloqueantes": [
    {
      "documentoTipoId": "id-del-tipo",
      "documentoTipo": "Licencia A-III",
      "fechaVencimiento": "2026-12-07T00:00:00.000Z",
      "estado": "AMARILLO",
      "diasDiferencia": 2
    }
  ],
  "documentosFaltantes": []
}
```

Un rol autorizado puede reenviar la asignación con `forzarOverride: true` y `overrideMotivo` no vacío. La respuesta `201` conserva `id`, `trabajadorId` y `estadoAsignacion`, e incluye el detalle anterior en `alerta`. Un override se confirma como `CONFIRMADA_CON_OVERRIDE` y se registra como `OVERRIDE_ASIGNACION` en la misma transacción que la inscripción. Para un cargo no determinado, el registro de auditoría incluye `codigoAlerta: "CARGO_NO_DETERMINADO"`. Una asignación ordinaria se confirma como `CONFIRMADA`. `requiereOverride` describe si la validación de esa asignación exigió autorización excepcional.

## Al editar las fechas de un frente

`PATCH /api/v1/frentes-trabajo/:id` revalida a los miembros cuando cambia el inicio o el fin. El nuevo rango se divide por las fechas de vigencia de la matriz para evaluar los requisitos de cada tramo. Cambiar la matriz por sí sola no inicia una revisión automática de todos los frentes.

Si hay documentos vencidos, por vencer, faltantes o un cargo no determinado, el rango se conserva y la API devuelve `409 FECHAS_FRENTE_CON_ALERTAS`. El panel muestra los miembros, el tramo y los documentos afectados. Operaciones, Gerencia y Superadministración pueden confirmar el cambio con `forzarOverride: true` y un motivo. La transacción registra la excepción en los miembros afectados y añade `OVERRIDE_FECHAS_FRENTE` al historial de auditoría. [SCRUM-31](https://fabianandrealv852.atlassian.net/browse/SCRUM-31)
