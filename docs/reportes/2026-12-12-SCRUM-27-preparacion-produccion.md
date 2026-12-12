# SCRUM-27 — Preparación de producción

- **Fecha** 2026-12-12
- **Jira** SCRUM-27, épica SCRUM-9
- **Rama** `feat/SCRUM-27-preparacion-produccion`
- **Estado** En curso.

## 1. Resumen

Se añade una comprobación de disponibilidad de la API y un monitor de API, panel y PWA. El equipo cuenta con un procedimiento para seleccionar planes, recuperar respaldos y acordar la aceptación.

## 2. Criterios de aceptación

| Criterio | Avance |
| --- | --- |
| Planes de producción | Propuesta documentada. Pendiente aprobar el costo y configurar las cuentas. |
| Respaldos | Procedimiento documentado y restauración lógica ensayada con datos ficticios. Pendiente comprobar el respaldo gestionado de producción. |
| Monitoreo y alertas | Verificación HTTP y workflow versionados. Pendientes los orígenes, destinatarios y la prueba de entrega de alertas. |
| Aceptación | Recorridos definidos para RR. HH., Operaciones y Gerencia. Pendiente la validación de los responsables. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/health.controller.ts`, `src/acreditacion/acreditacion.module.ts` | Disponibilidad de PostgreSQL y Redis por HTTP. |
| `src/health.controller.spec.ts`, `scripts/probar-arranque.mjs` | Pruebas de éxito, fallos y arranque. |
| `scripts/verificar-produccion.mjs`, `.github/workflows/monitoreo.yml` | Monitor ejecutable y flujo programado y manual. |
| `docs/PRODUCCION.md` | Operación, respaldo, recuperación y aceptación. |

## 4. Decisiones de diseño

El monitor usa solo rutas públicas. La comprobación de dependencias tiene un límite de dos segundos. El workflow programado se activa al configurar los orígenes del entorno.

## 5. Seguridad

La comprobación pública devuelve el estado general. Los archivos de respaldo requieren cifrado, acceso restringido y evidencia sin datos personales. El workflow necesita permiso de lectura del repositorio.

## 6. Cómo probarlo

Ejecutar `npm test -- --runInBand src/health.controller.spec.ts` y `npm run build`. Con PostgreSQL y Redis de pruebas, ejecutar `node scripts/probar-arranque.mjs`. El monitor recibe los orígenes mediante `MONITOR_BACKEND_URL` y `MONITOR_PWA_URL`.

## 7. Verificación realizada y alcance

- Pasaron la compilación, las cuatro pruebas de disponibilidad y el arranque con PostgreSQL y Redis en desarrollo y producción.
- El monitor comprobó la API, el HTML del panel y el manifiesto versionado de la PWA. Con Redis en pausa, la API devolvió 503 y el monitor terminó con error.
- Se exportó y restauró una base PostgreSQL local en otra base aislada y se verificaron los recuentos de usuarios y mineras. El ensayo usó datos ficticios.

## 8. Pendientes

- [ ] Aprobar planes y confirmar su aplicación.
- [ ] Confirmar respaldos gestionados y recuperación en un entorno del equipo.
- [ ] Configurar el monitor y comprobar la recepción de alertas.
- [ ] Obtener aceptación de RR. HH., Operaciones y Gerencia.

## 9. Contexto para mantenimiento

El monitor comprueba disponibilidad técnica. La aceptación requiere recorridos reales con cuentas de los roles funcionales.
