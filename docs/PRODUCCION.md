# Producción y aceptación de la plataforma

## Infraestructura propuesta

| Servicio | Configuración para producción | Evidencia del cambio |
| --- | --- | --- |
| `minera-backend` en Render | Instancia web de pago. Evaluar Starter como punto de partida y validar memoria y tiempos con el volumen previsto. El plan Free suspende por inactividad. | Tipo de instancia y último despliegue correcto. [Render](https://render.com/docs/free) |
| `minera-redis` en Render | Instancia Key Value de pago con persistencia habilitada, en la región del backend. | Tipo de instancia, persistencia y recálculo ejecutado. [Render Key Value](https://render.com/docs/key-value) |
| PostgreSQL en Supabase | Proyecto de producción en una organización Pro como mínimo. Mantener staging separado. Pro evita la pausa por inactividad y ofrece siete días de respaldos diarios. | Plan del proyecto y fecha del último respaldo. [Pausas](https://supabase.com/docs/guides/platform/free-project-pausing) · [Respaldos](https://supabase.com/docs/guides/platform/backups) |

El Blueprint actual conserva la configuración gratuita. Tras aprobar el presupuesto, acordar los planes y actualizar el Blueprint y el Dashboard de forma coordinada. Usar los pasos de despliegue del repositorio y validar también las variables de correo, R2 y CORS. [Guía de CI/CD](CI_CD.md)

## Respaldos y restauración

1. En el proyecto de producción, revisar **Database → Backups** y registrar la fecha y hora del primer respaldo disponible. Acordar con el equipo la pérdida máxima tolerable (RPO) y el tiempo de recuperación (RTO). Evaluar PITR si el intervalo diario supera lo acordado.
2. Ensayar la recuperación en una base aislada. Si se usa un respaldo lógico, guardar el archivo cifrado y con acceso limitado. Usar la conexión directa o el pooler en modo sesión. Registrar la versión de PostgreSQL, la fecha del respaldo y la duración del ensayo.
3. En la base restaurada, comprobar las tablas `usuario`, `trabajador`, `documento` y `trabajador_estado_contexto`, el estado de las migraciones y los permisos del rol de aplicación. Levantar una API de prueba apuntando a esa base y validar inicio de sesión y un reporte.
4. PostgreSQL conserva las referencias de documentos. Los objetos se almacenan en R2. Acordar su política de retención y comprobar una descarga durante el ensayo de recuperación.

## Monitoreo y respuesta a caídas

- El endpoint público `GET /api/v1/health/ready` verifica PostgreSQL y Redis. Responde `200` cuando están disponibles y `503` si falla una comprobación. El health check de Render mantiene `GET /api/v1/health` como señal del proceso.
- En GitHub Actions, configurar las variables `MONITOR_BACKEND_URL` y `MONITOR_PWA_URL` con los orígenes de producción, sin barra final. Ejecutar manualmente **Monitoreo de producción** tras integrar el PR y comprobar que aparecen los tres resultados. La ejecución programada comprueba API, panel y manifiesto de la PWA cada 15 minutos. GitHub puede demorar ejecuciones previstas. [Programación de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
- Configurar un monitor externo para `/api/v1/health/ready` con los destinatarios de guardia del equipo. Activar en Render las notificaciones de despliegue y servicio. En staging, provocar un fallo controlado y confirmar que llega la alerta y el aviso de recuperación. [Notificaciones de Render](https://render.com/docs/notifications)
- Ante una alerta, contrastar el estado de Render, Supabase y Redis con el último despliegue. Registrar horas del fallo y de recuperación y repetir las verificaciones funcionales afectadas.

## Aceptación con el equipo

Usar cuentas de prueba y datos sintéticos en un entorno de aceptación. Para cada recorrido registrar fecha, responsable funcional, versión, resultado y evidencia sin incluir credenciales o datos personales.

| Rol | Recorrido | Resultado esperado |
| --- | --- | --- |
| RR. HH. | Buscar por apellido, subir un PDF y consultar la matriz para un cargo. | Se muestra el semáforo, el documento se registra y la matriz refleja el requisito correspondiente. |
| Operaciones | Crear un frente y asignar a un trabajador de prueba con un documento vencido. | Se muestra el bloqueo y su motivo. Una excepción autorizada queda registrada con la justificación. |
| Gerencia | Consultar reportes por minera, cargo y fechas. | Se muestran los valores del filtro, la tendencia y los indicadores de habilitación acordes a los registros de prueba. |

El responsable de cada área valida su recorrido antes del cierre de SCRUM-27. Registrar incidencias y volver a verificar los recorridos afectados después de corregirlas.
