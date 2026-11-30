# SCRUM-15 — Endpoint candidato-cargo (¿cumple al 100%?)

- **Fecha:** 2026-11-29
- **Jira:** SCRUM-15 (Sprint 2, épica E1). Responsable: Fabián Álvarez.
- **Rama:** `feature/SCRUM-15-candidato-cargo`
- **Estado:** listo para PR.

## 1. Resumen

Se implementa el endpoint `GET /api/v1/candidato-cargo` (y su alias `GET /api/v1/reportes/candidato-cargo`), diseñado para Operaciones y Gerencia. Permite evaluar en tiempo real si un trabajador o postulante cumple con el 100% de los requisitos obligatorios de acreditación para desempeñarse en un cargo dentro de una unidad minera, respondiendo un booleano directo `cumple: true/false`, el porcentaje de avance, y detallando los requisitos faltantes o por vencer (en alerta).

## 2. Criterios de aceptación

| Criterio | Cómo se cumple |
|---|---|
| Endpoint que recibe trabajador, minera y cargo | `GET /api/v1/candidato-cargo?trabajadorId=...&mineraId=...&cargoId=...` validado mediante `CandidatoCargoQueryDto` con compatibilidad camelCase y snake_case. |
| Responde cumple/no cumple y lista los requisitos faltantes o por vencer | Respuesta con `cumple: boolean`, `porcentajeAvance: number` y lista estructurada en `faltantes[]` con `documentoTipoId`, `documentoTipo`, `motivo` (`FALTANTE`, `VENCIDO`, `EN_ALERTA`) y `diasRestantes`. |
| Reutiliza la lógica de matriz-cumplimiento | `evaluarCandidatoCargo` invoca directamente `obtenerMatrizCumplimiento` de `MatrizCumplimientoService`, garantizando consistencia absoluta con el cálculo de RN-01, RN-02 y el worker BullMQ. |
| Tests con casos de Antapacay (2 requisitos) y Las Bambas (4) | Suite unitaria `candidato-cargo.service.spec.ts` con 10 pruebas exhaustivas cubriendo los casos de Antapacay (DNI y Licencia) y Las Bambas (DNI, Antecedentes, Médico y Licencia). |

## 3. Archivos

**Nuevos**
| Ruta | Para qué sirve |
|---|---|
| `src/acreditacion/dto/candidato-cargo-query.dto.ts` | DTO con validaciones UUID v4 y soporte de parámetros camelCase y snake_case |
| `src/acreditacion/candidato-cargo.controller.ts` | Controlador REST con rutas `/api/v1/candidato-cargo` y `/api/v1/reportes/candidato-cargo` |
| `src/acreditacion/candidato-cargo.service.spec.ts` | 10 tests unitarios con los casos de Antapacay (2 requisitos) y Las Bambas (4 requisitos) |
| `src/acreditacion/candidato-cargo.controller.spec.ts` | 3 tests unitarios validando configuración, roles RBAC y delegación |

**Modificados**
| Ruta | Qué cambió |
|---|---|
| `src/acreditacion/matriz-cumplimiento.service.ts` | Se agregó el método `evaluarCandidatoCargo` y la interfaz `EvaluacionCandidatoResponse` |
| `src/acreditacion/acreditacion.module.ts` | Se registró el controlador `CandidatoCargoController` |

## 4. Decisiones de diseño

- **Reutilización y contrato unificado**: En lugar de duplicar la resolución de matrices y fechas de semáforos, `evaluarCandidatoCargo` reutiliza `obtenerMatrizCumplimiento`. De este modo, cualquier ajuste en las matrices de requisitos o en las ventanas de alerta impacta de manera unificada en ambos endpoints.
- **Rutas duales**: Se registraron simultáneamente las rutas `GET /api/v1/candidato-cargo` y `GET /api/v1/reportes/candidato-cargo` para respetar tanto las rutas REST del dominio como la especificación de reportería de la Documentación Técnica Maestra.
- **Diferenciación de motivos en faltantes**: Se catalogan los motivos no cumplidos en `FALTANTE` (sin carga), `VENCIDO` (caducado) y `EN_ALERTA` (próximo a vencer dentro de la ventana de semáforo amarillo), facilitando la acción inmediata al evaluador.

## 5. Seguridad

- **RBAC**: Permite acceso a `OPERACIONES`, `GERENCIA`, `RRHH` y `SUPER_ADMIN`.
- **Aislamiento RN-08**: Permite al rol `TRABAJADOR` auto-evaluarse para postular a un cargo, pero restringe la consulta sobre terceros con `403 Forbidden`.
- **Headers**: Se aplica `Cache-Control: no-store` para evitar caching de datos sensibles de candidatos.

## 6. Cómo probarlo

Ejecutar tests unitarios específicos:
```bash
npm test -- src/acreditacion/candidato-cargo
```

Ejecutar suite completa de tests:
```bash
npm test
```

Compilar:
```bash
npm run build
```

## 7. Verificación realizada

- **Tests unitarios:** 13 nuevos tests (10 de lógica y casos de negocio + 3 de controlador). Todos pasando al 100%.
- **Casos de prueba Antapacay (2 reqs):** Cumple 100%, falta licencia (50%), licencia en alerta (50%), licencia vencida (50%).
- **Casos de prueba Las Bambas (4 reqs):** Cumple 100%, candidato de Antapacay evaluado para Las Bambas (50%), falta 1 requisito (75%), documentos vencidos y en alerta simultáneos.
- **Compilación:** `nest build` compila con 0 errores.
