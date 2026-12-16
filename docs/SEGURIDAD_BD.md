# Seguridad de la base de datos

## Roles de PostgreSQL

- `postgres` ejecuta las migraciones mediante `DIRECT_URL`.
- `minera_app` ejecuta la API mediante `DATABASE_URL`. Debe ser `NOBYPASSRLS`, sin privilegios de superusuario y sin propiedad de las tablas protegidas.

El administrador provisiona el rol una vez por base de datos y define la contraseña fuera del repositorio. Ejemplo de permisos para el esquema de la aplicación:

```sql
CREATE ROLE minera_app LOGIN PASSWORD '<definir>' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO minera_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO minera_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO minera_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO minera_app;
```

## Acceso a rutas HTTP

El guard global de JWT se ejecuta antes de `RolesGuard`. Cada ruta declara una lista de roles con `@Roles(...)` o se marca explícitamente con `@Public()`. `@Roles` puede declararse en el controlador y sobrescribirse en un método. Una solicitud con sesión válida recibe `403 ROL_NO_AUTORIZADO` si la ruta carece de roles, si la lista está vacía o si el rol del usuario queda fuera de ella.

El inicio de sesión y las rutas de salud usan `@Public()`. El disparador interno de notificaciones usa ese decorador para aceptar llamadas sin JWT y verifica su propio secreto en `x-notificaciones-secret`. Las rutas móviles exigen el rol `TRABAJADOR` y `MobileSelfAccessGuard` comprueba que los datos correspondan a su sesión. [SCRUM-40](https://fabianandrealv852.atlassian.net/browse/SCRUM-40)

## Sesiones y recuperación

El backend firma y verifica JWT con `HS256`. En cada solicitud protegida consulta la cuenta por su identificador, verifica que esté activa y compara la versión de sesión. Conserva las 8 h de vigencia para reducir los reingresos durante un turno. Un cambio de contraseña o de estado incrementa la versión en PostgreSQL e invalida los JWT previos. Durante el primer despliegue se debe volver a iniciar sesión para obtener un token con versión.

El código de acceso de un trabajador vence en 30 minutos. PostgreSQL guarda un hash y consume el código al guardar la contraseña con bcrypt. El canje público acepta códigos y devuelve el mismo error para códigos desconocidos, vencidos o usados. Aplica el límite de cinco intentos por minuto del guard HTTP. Las emisiones y los canjes procesados se registran en auditoría. Las solicitudes mal formadas o limitadas se registran en los logs sin correo, DNI, código ni contraseña. [SCRUM-41](https://fabianandrealv852.atlassian.net/browse/SCRUM-41) · [SCRUM-44](https://fabianandrealv852.atlassian.net/browse/SCRUM-44)

## Ámbito por empresa

La auditoría `prisma/verificar-rls.sql` comprueba la protección efectiva de 12 tablas y sus 38 políticas. La API configura `app.rol`, `app.trabajador_id` y `app.empresa_id` con parámetros locales a la transacción. Las consultas y sus relaciones deben usar el cliente de esa transacción.

`withRlsContext` admite los roles de `RolUsuario` y el contexto interno `SISTEMA_NOTIFICACIONES`. Los identificadores se pasan como texto parametrizado en `set_config`. Un contexto con un rol desconocido o un identificador inválido se rechaza antes de iniciar la transacción. Cuando falta un identificador, se configura una cadena vacía y RLS restringe el ámbito según la política de la tabla.

| Contexto | Ámbito de lectura |
| --- | --- |
| Ausente, vacío o desconocido | Cero filas en las tablas protegidas. |
| `TRABAJADOR` | Sus propias filas de trabajador, etiquetas, documentos y estado de contexto. |
| `RRHH`, `OPERACIONES`, `GERENCIA` | Trabajadores, frentes, convoyes y sus relaciones de la empresa informada en el JWT, según los permisos de cada ruta. Sin empresa, el ámbito devuelve cero filas. Los reportes de Gerencia consultan el estado y el historial con este mismo ámbito. |
| `SUPER_ADMIN` | Ámbito global que incluye frentes y convoyes históricos pendientes de atribución. |
| `SISTEMA_NOTIFICACIONES` | Lectura interna para el recálculo y el procesamiento de notificaciones. |

Una minera puede trabajar con varias empresas. La relación `EmpresaMinera` autoriza a programar personal de la empresa titular en esa minera. Compartir la minera mantiene separados los expedientes y la programación de cada empresa. [SCRUM-35](https://fabianandrealv852.atlassian.net/browse/SCRUM-35)

## Escrituras

- `trabajador` permite altas, importaciones, cambios y bajas lógicas a `RRHH` en su empresa y a `SUPER_ADMIN` en cualquier empresa. [Guía de carga](CARGA_TRABAJADORES.md)
- Las altas de frentes y convoyes y las asignaciones de personal requieren una relación `EmpresaMinera` activa. El trabajador debe pertenecer a la empresa titular, incluso si asigna `SUPER_ADMIN`. Los códigos de convoy son únicos dentro de cada empresa.
- Al crear un frente o un convoy como `SUPER_ADMIN`, el cuerpo de la solicitud puede incluir `empresaId`. Sin ese valor se usa la empresa de la sesión, si existe. En una sesión sin empresa, la API toma la única empresa activa de la minera y devuelve `400` si la selección es ambigua.
- `documento` aplica la regla de titularidad descrita abajo. El contexto `SISTEMA_NOTIFICACIONES` actualiza el semáforo.
- `trabajador_estado_contexto` permite altas y cambios al contexto `SISTEMA_NOTIFICACIONES`.

El recálculo serializa el trabajo para un mismo trabajador. El semáforo, los avisos y los contextos se escriben juntos. El trigger de SCRUM-22 registra el historial en la misma transacción. La carga inicial conserva su propia transacción con el aviso correspondiente. Si el recálculo posterior falla, el recálculo diario puede retomarlo.

### Titularidad de `POST /api/v1/documentos`

| Rol | Expedientes en los que puede cargar |
| --- | --- |
| `TRABAJADOR` | El vinculado a su sesión. |
| `RRHH`, `OPERACIONES` | Los de la empresa asociada a su sesión. Se requiere un `empresaId` válido y coincidente. |
| `SUPER_ADMIN` | Los de cualquier empresa. |
| `GERENCIA` | La carga está reservada a los roles anteriores. |

Cuando RR. HH. u Operaciones solicita un identificador ajeno o inexistente, RLS devuelve el mismo `404 TRABAJADOR_NO_ENCONTRADO`. Un trabajador que solicita un expediente distinto del suyo recibe `403`. Ambas comprobaciones ocurren antes de subir el archivo a R2.

PostgreSQL comprueba la misma regla al insertar el documento y su aviso inicial. El worker conserva su propio contexto para el recálculo. Los permisos del endpoint de lectura de enlaces firmados conservan sus propias reglas. [SCRUM-32](https://fabianandrealv852.atlassian.net/browse/SCRUM-32)

### Límites de `POST /api/v1/documentos`

La ruta valida el JWT y el rol antes de leer el cuerpo de la carga. Una solicitud sin sesión válida recibe `401`. Un rol sin permiso de carga recibe `403`.

| Tipo de archivo | Máximo decodificado |
| --- | --- |
| `application/pdf` | 10 MiB (10 485 760 bytes) |
| `image/jpeg` | 10 MiB (10 485 760 bytes) |
| `image/png` | 10 MiB (10 485 760 bytes) |

El panel envía un archivo Base64 en JSON. El cuerpo completo admite hasta 14 MiB (14 680 064 bytes) para incluir la codificación y los metadatos. Si el archivo supera su límite, la API devuelve `413 ARCHIVO_MUY_GRANDE`. Si el cuerpo supera su límite, devuelve `413 CUERPO_DOCUMENTO_MUY_GRANDE`. Los formularios URL-encoded conservan el límite ordinario de 100 KiB. [SCRUM-36](https://fabianandrealv852.atlassian.net/browse/SCRUM-36)

### Detección y descarga de archivos

La API detecta PDF, JPEG y PNG por su firma binaria. La extensión y el `ContentType` en R2 se obtienen del tipo detectado. `archivoMimeType` sigue siendo un campo opcional del JSON por compatibilidad. Si la firma falta, el detector falla o identifica otro formato, la API devuelve `400 TIPO_ARCHIVO_NO_PERMITIDO` antes de guardar el objeto y el documento. [SCRUM-37](https://fabianandrealv852.atlassian.net/browse/SCRUM-37)

Las cargas nuevas guardan `Content-Disposition: attachment` en los metadatos compatibles de R2. Los enlaces firmados descargan directamente del dominio S3 de Cloudflare. Helmet agrega `X-Content-Type-Options: nosniff` en las respuestas de NestJS. Para garantizar esa cabecera en la respuesta binaria haría falta una capa que controle la entrega del archivo. La descarga de objetos históricos depende de sus metadatos. [Compatibilidad S3 de Cloudflare R2](https://developers.cloudflare.com/r2/api/s3/api/) · [Enlaces prefirmados de Cloudflare R2](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)

### Conciliar objetos de documentos en R2

La API valida el expediente y el archivo, sube el objeto y guarda el documento junto con el aviso inicial en una transacción de PostgreSQL. Si falla la escritura antes de que la transacción esté lista para confirmarse, intenta borrar el objeto. Si falla el borrado o se pierde la confirmación de la transacción, el registro de la API identifica el objeto por su huella SHA-256. Los fallos de recálculo después de guardar el documento conservan el archivo. [SCRUM-33](https://fabianandrealv852.atlassian.net/browse/SCRUM-33)

El comando de conciliación es de solo lectura. Compara las cargas de más de 24 horas bajo `documentos/` con las referencias de la tabla `documento` y reporta las huellas de los posibles huérfanos. Ejecútalo con `DIRECT_URL` de la base administradora y las variables de acceso de R2 del mismo entorno en el proceso. La cuenta de R2 para este comando necesita listar el bucket. La cuenta de la API necesita además poder eliminar los objetos de una carga fallida. [Operaciones S3 admitidas en R2](https://developers.cloudflare.com/r2/api/s3/api/#implemented-object-level-operations)

```sh
npm run documentos:reconciliar
```

Cada línea `posibleHuerfano` contiene una huella SHA-256, seguida al final por los totales `revisados` y `sinReferencia`. Para comparar un candidato con una clave obtenida en un canal autorizado, calcula `printf '%s' "$CLAVE_R2" | sha256sum`. Comprueba la referencia contra la base primaria antes de eliminar un objeto manualmente. Si el comando falla, repite la conciliación completa.

## Verificación y despliegue

En CI, `prisma/ci-minera-app.sql` crea el rol restringido antes de migrar. La conexión de administración se usa para las migraciones y para preparar y limpiar las filas de prueba. Los servicios, las rutas HTTP y las comprobaciones de RLS se conectan directamente como `minera_app`.

Para pasar la auditoría en staging, ejecuta la consulta con la conexión de la API. Usa los valores de staging y guarda la salida como evidencia:

```sh
psql "$DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 \
  -c 'SET TRANSACTION READ ONLY' -f prisma/verificar-rls.sql
```

La salida identifica el rol, las tablas, el estado efectivo de RLS y las políticas. Los permisos SQL de escritura que aparecen en la salida están sujetos a las políticas RLS de cada operación.

Para ejecutar localmente las suites de integración, usa dos conexiones a la misma base de pruebas ya migrada. `DIRECT_URL` debe apuntar al administrador de esa base y `DATABASE_URL` a su rol `minera_app`:

```sh
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

Valida en staging con `minera_app` el login, la búsqueda, la matriz, los documentos, los frentes y reportes, el acceso del trabajador y el recálculo. Comprueba que las cuentas de RR. HH., Operaciones y Gerencia tengan asignada su empresa y que renueven la sesión después de un cambio de empresa. Coordina el despliegue con el equipo. Si una versión anterior de la API sigue sirviendo después de aplicar la migración, sus consultas que omiten el contexto pueden devolver resultados vacíos hasta que arranque la versión actualizada.

La migración atribuye los registros anteriores a la empresa común de sus miembros. Para frentes y convoyes sin miembros usa la única empresa activa de la minera, si existe. Los registros con personal de varias empresas o sin un titular deducible quedan bajo revisión de administración. Consulta estos casos con la conexión administradora y confirma la empresa y la pertenencia de sus miembros antes de asignarles un titular.

```sql
SELECT id, minera_id FROM public.frente_trabajo WHERE empresa_id IS NULL;
SELECT id, minera_id FROM public.convoy WHERE empresa_id IS NULL;
```

El seed usa `SEED_ADMIN_PASSWORD` y conserva la contraseña del administrador existente. Guarda las credenciales fuera del repositorio. [SCRUM-28](https://fabianandrealv852.atlassian.net/browse/SCRUM-28)
