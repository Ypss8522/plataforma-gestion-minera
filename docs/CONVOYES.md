# Convoyes y validación de escoltas

Las rutas bajo /api/v1 requieren JWT de OPERACIONES, GERENCIA o SUPER_ADMIN.

| Método y ruta | Entrada | Éxito |
|---|---|---|
| POST /convoyes | codigo y mineraId | 201 con el convoy creado |
| GET /convoyes | — | 200 con los convoyes |
| GET /convoyes/:id/miembros | — | 200 con las asignaciones |
| POST /convoyes/:id/miembros | trabajadorId | 201 con la asignación |
| DELETE /convoyes/:id/miembros/:trabajadorId | — | 204 |

La pertenencia al convoy identifica la asignación. El modelo carece de rol por miembro. El alta valida a todos sus miembros con la minera del convoy y los cargos identificados por SCRUM-19. Se exige al menos un requisito obligatorio vigente. Cada tipo con caducidad debe tener evidencia disponible hoy que venza después del día 30, contando por días UTC. Un tipo sin caducidad se satisface con evidencia disponible. Una renovación puede cubrir una carga anterior del mismo tipo.

El bloqueo es definitivo para ese intento. La API rechaza campos de override. Un 409 con código ESCOLTA_NO_HABILITADO incluye documentosProblematicos dentro de error.detalle. Cada entrada lleva documentoTipoId, documentoTipo, estado y fechaVencimiento. Los estados son AMARILLO (0 a 30 días inclusive), ROJO (vencido) y FALTANTE (fecha null). Si falta el cargo o la matriz carece de requisitos obligatorios, error.code es CARGO_NO_DETERMINADO o MATRIZ_SIN_REQUISITOS y la lista está vacía. Regularizar los datos permite reintentar. Un código de convoy duplicado o una membresía repetida también devuelve 409. Una referencia inexistente devuelve 404.
