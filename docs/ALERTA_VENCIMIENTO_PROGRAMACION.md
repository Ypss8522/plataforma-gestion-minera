# Alertas de vencimiento al programar personal

`POST /api/v1/frentes-trabajo/:id/miembros` conserva los campos `trabajadorId`, `rolEnFrente`, `tipoAsignacion`, `forzarOverride` y `overrideMotivo`. Requiere JWT de `OPERACIONES`, `GERENCIA` o `SUPER_ADMIN`.

El servicio valida los tipos de documento obligatorios de la matriz de la minera del frente. Usa la versión vigente al inicio, por cada cargo de acreditación del trabajador. Los cargos se determinan por sus contextos en esa minera y por coincidencias de nombres con sus tags. Cuando ambos faltan, se consideran los cargos configurados en la matriz de la minera, como en el recálculo de acreditación. `LIDER` y `AYUDANTE` describen la función en el frente.

El rango comprende los días de inicio y fin en UTC, incluidos ambos extremos. Para un frente sin fecha fin solo se evalúa el día de inicio. Se usan las fechas de vencimiento. Una fecha anterior al inicio se marca `ROJO`; una fecha entre inicio y fin se marca `AMARILLO`. Por tipo se elige la mejor evidencia disponible al inicio. Una renovación que cubre el rango descarta la alerta de ese tipo. Un tipo obligatorio sin evidencia utilizable figura entre los faltantes.

## Respuesta de bloqueo

Si hay vencimientos, faltantes o el trabajador carece de habilitación al 100 % para la minera, la API devuelve `409` con `error.code = TRABAJADOR_NO_DISPONIBLE`. `error.detalle` incluye `requiereOverride`, `documentosBloqueantes` y `documentosFaltantes`. Cada alerta incluye el nombre e ID del tipo, `fechaVencimiento`, `estado` y `diasDiferencia`. Los días se cuentan desde el inicio del frente. Un valor negativo indica que el documento ya estaba vencido al inicio.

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

Un rol autorizado puede reenviar la asignación con `forzarOverride: true` y `overrideMotivo` no vacío. La respuesta `201` conserva `id`, `trabajadorId` y `estadoAsignacion`, e incluye el detalle anterior en `alerta`. Un override se confirma como `CONFIRMADA_CON_OVERRIDE` y se registra como `OVERRIDE_ASIGNACION` en la misma transacción que la inscripción. Una asignación ordinaria se confirma como `CONFIRMADA`. `requiereOverride` describe si la validación de esa asignación exigió autorización excepcional.
