# SCRUM-23 — Notificaciones por vencimiento

Rama `feat/SCRUM-23-notificaciones-vencimiento`, creada desde el commit `4952151` de SCRUM-21. Se consultaron SCRUM-23 y la épica del Sprint 4 en Jira. [SCRUM-23](https://fabianandrealv852.atlassian.net/browse/SCRUM-23) · [SCRUM-8](https://fabianandrealv852.atlassian.net/browse/SCRUM-8)

## Decisiones

- Bandeja propia y correo por Resend. Web Push pertenece a la etapa PWA.
- La migración `20261206190000_scrum_23_notificaciones` crea los avisos con `leidaEn` y unicidad por documento y estado. También crea la cola de entrega en PostgreSQL, con estado, intentos y unicidad por cuenta y día local. Varios avisos referencian el mismo envío. El móvil accede a sus avisos y marca su lectura mediante el guard existente, filtros por trabajador y RLS. La cola tiene políticas exclusivas para el contexto interno.
- Se reutiliza el cálculo del semáforo de SCRUM-10. Las transiciones y las cargas ya en alerta guardan el aviso en la misma transacción. Se admite cargar un documento vencido para cubrir el caso de primera carga roja. El trabajador solo puede cargar sus propios documentos. La fecha de activación evita avisos individuales si el documento ya estaba en el mismo estado de alerta.
- El corte de las 07:00 de Lima agrupa los avisos sin lote. Se entrega un resumen por correo a RRHH activo con empresa, filtrado por esa empresa. Incluye estados vigentes a la hora de preparar el resumen, aunque sean históricos. Los avisos de trabajadores creados después del corte quedan para el siguiente día.
- La entrega se ejecuta por separado mediante Nest Schedule, ya instalado. PostgreSQL reserva el lote y limita los intentos. Resend recibe una clave estable y el mismo contenido en los reintentos, acotados al día local para respetar el período de idempotencia. Los lotes no intentados se recuperan tras el vencimiento, y los intentados con desenlace incierto conservan su estado para evitar duplicados. La cuota local de 100 incluye a RRHH.
- El disparador externo protegido con secreto encola el recálculo de Bull. Su procesador solicita la preparación de envíos pendientes al terminar. El sondeo independiente también recupera trabajo tras un reinicio. Se corrigieron las menciones a BullMQ en los logs de esos componentes.

## Pruebas

- `src/notificaciones/notificaciones.postgres.spec.ts` usa HTTP, JWT, PostgreSQL y un rol de prueba sin bypass. Ejercita el disparador válido e inválido, transiciones a amarillo y rojo, primera carga, exclusión histórica, unicidad, paginación, aislamiento por guard y RLS, marca de lectura idempotente y 403 por rol. Verifica el correo agrupado, el resumen separado por empresa, el fallo transitorio con reintento y clave estable, y el estado fallido tras el quinto intento. El proveedor se simula.
- Se actualizó la prueba de SCRUM-10 para la escritura transaccional. La prueba HTTP de SCRUM-21 usa una clave JWT aislada del entorno de CI. Se incorporó la suite a CI y se ejecutan las pruebas en serie para evitar que el recálculo global afecte a fixtures de otras suites.
- Pasaron lint, build y **277 pruebas en 27 suites** con PostgreSQL 16 temporal. Cobertura global de líneas **87,04 %**. La base desechable se creó desde el schema de Prisma y se cargaron las políticas para comprobar RLS.

## Pendientes

- La migración está lista para revisión. Quedan pendientes la ejecución de GitHub Actions y la verificación del despliegue en staging con el rol de runtime.
- Resend exige un dominio de envío verificado para destinatarios distintos del correo de la cuenta. Staging necesita subdominio propio, DNS con SPF y DKIM, clave de envío, remitente, secreto del cron y fecha de activación. Queda pendiente una prueba real de entrega cuando se configure el proveedor. [Restricción del remitente de pruebas](https://resend.com/docs/api-reference/errors)
- Render Free puede suspender los procesos. Para producción se necesita una instancia siempre activa o un cron externo que despierte el backend. Con una suspensión prolongada se genera el resumen actual al recuperar servicio, sujeto al corte local. Los lotes fallidos permanecen registrados para revisar.
- Web Push y la verificación de entregas con webhooks quedan fuera del alcance de esta historia.

## Impacto en otros equipos

- Móvil consume la nueva bandeja paginada y la marca de lectura descritas en [docs/NOTIFICACIONES_VENCIMIENTO.md](../NOTIFICACIONES_VENCIMIENTO.md).
- Acreditación usa el mismo cálculo del worker y registra avisos al cargar los documentos. Las dependencias del worker tienen las variables obligatorias documentadas en la guía y en `.env.example`.
- RRHH recibe solo el resumen de la empresa vinculada. Se transmiten a Resend la dirección de correo, el nombre del trabajador en el resumen y la información de vencimiento. El cuerpo y los logs excluyen DNI y enlaces de almacenamiento.

## Revisión previa al PR

- Admitir la primera carga roja es intencional y cubre la decisión de SCRUM-23. Las pruebas confirman el rojo con su aviso y el rechazo de una carga ajena. También verifican que los controles de tamaño, MIME declarado y fecha de vencimiento obligatoria siguen bloqueando solicitudes inválidas antes del almacenamiento. La verificación de contenido en storage sigue por su ruta existente.
- El consumidor dejó de ser un requisito para recuperar un lote vencido que nunca se intentó. La preparación cierra y recupera ese lote antes de agrupar. Una prueba llenó las 100 plazas, comprobó que el proveedor no recibió el excedente y verificó que el aviso pasó al lote del día siguiente una sola vez aunque se repita la preparación.
- El disparador usa hashes de longitud fija y comparación en tiempo constante. La prueba HTTP verifica 403 con secreto ausente, 202 con secreto autorizado y 429 al superar cinco solicitudes por minuto.
- La guía detalla las políticas que SCRUM-28 debe preservar, el rol de migraciones y el tratamiento de datos enviados a Resend. Queda pendiente confirmar con el cliente la forma de identificar al trabajador en el resumen antes de usar datos reales.
- La revisión aprobó lint, build y **283 pruebas en 28 suites** con PostgreSQL temporal. Cobertura global de líneas **87,31 %**.

## Seguimiento del recálculo con RLS

El PR #25 ya se integró. Este seguimiento parte de `origin/main` en `49aba09` y agrega `20261210090000_scrum_23_recalculo_contexto` como migración nueva. La migración de notificaciones original permanece en el historial.

| Trabajo | Tablas y políticas |
|---|---|
| SCRUM-23 inicial | `notificacion_vencimiento` y `envio_notificacion` con RLS. `documento` con política de alta por el actor y actualización de semáforo por el contexto de sistema. |
| Seguimiento de SCRUM-23 | `trabajador_estado_contexto` habilita RLS y recibe INSERT y UPDATE solo para `SISTEMA_NOTIFICACIONES`. La política de lectura manual se conserva y se instala si falta. El script manual evita duplicarla. |
| SCRUM-22 | El trigger de `trabajador_estado_contexto` registra la evolución en `estado_contexto_historial` en la misma transacción. |
| SCRUM-28 | Denegación sin contexto y alcance explícito para roles de usuario en `documento`, `trabajador` y `trabajador_estado_contexto`. Debe incluir el contexto de sistema para las lecturas del recálculo y preservar sus permisos de escritura. |

Se reutiliza `SISTEMA_NOTIFICACIONES` porque el recálculo ya lo usa para cambiar el semáforo y registrar el aviso. El individual, el diario y los cambios de matriz usan el mismo recálculo transaccional por trabajador. El diario continúa con otros trabajadores si uno falla y reporta el job como fallido al terminar. El alta inicial conserva su transacción con el aviso inicial y registra un fallo genérico si el recálculo posterior falla. El archivo y su registro inicial pueden haber quedado guardados en ese caso.

Se amplió la suite de PostgreSQL para verificar los cambios de semáforo y contexto, la denegación a RRHH y TRABAJADOR, y la reversión tras una falla simulada. CI activa el SQL de políticas de la base de pruebas antes de ejecutar la suite.

**Verificación del seguimiento.** Pasaron lint, build y **291 pruebas en 29 suites** con PostgreSQL 16 temporal, con **87,84 % de cobertura de líneas**. El esquema desechable se creó con Prisma y se cargaron el DDL de políticas y el trigger para la prueba. La suite de notificaciones usa SET ROLE con un rol sin bypass. La suite de Gerencia verificó el historial de SCRUM-22. La prueba invoca el servicio de recálculo diario, sin un Redis externo. Quedan pendientes el CI del futuro PR y el despliegue de la migración.
