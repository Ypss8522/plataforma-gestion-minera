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

## Políticas de trabajador, documento y estado de contexto

Las migraciones habilitan RLS y reemplazan las políticas anteriores de lectura. El SQL `prisma/rls-policies.sql` verifica su instalación. La API configura `app.rol`, `app.trabajador_id` y `app.empresa_id` con parámetros locales a la transacción. Las consultas y sus relaciones deben usar el cliente de esa transacción.

| Contexto | Lectura en las tres tablas |
| --- | --- |
| Ausente, vacío o desconocido | Cero filas. |
| `TRABAJADOR` | Filas asociadas a su identificador. Un identificador ausente devuelve cero filas. |
| `RRHH`, `OPERACIONES`, `GERENCIA`, `SUPER_ADMIN` | Lectura interna según el alcance actual de SCRUM-28. Las rutas conservan sus validaciones adicionales, como la empresa en la lectura de enlaces firmados. |
| `SISTEMA_NOTIFICACIONES` | Lectura interna del worker de recálculo y del procesamiento de notificaciones. |

La autorización por empresa de trabajadores, frentes y convoyes se aborda en SCRUM-35. [SCRUM-35](https://fabianandrealv852.atlassian.net/browse/SCRUM-35)

## Escrituras

- `trabajador` permite altas y cambios a `RRHH` y `SUPER_ADMIN`. La baja es lógica. [Guía de carga](CARGA_TRABAJADORES.md)
- `documento` permite altas a `RRHH` y `SUPER_ADMIN` y al trabajador para su expediente. El contexto `SISTEMA_NOTIFICACIONES` actualiza el semáforo.
- `trabajador_estado_contexto` permite altas y cambios al contexto `SISTEMA_NOTIFICACIONES`.

El recálculo serializa el trabajo para un mismo trabajador. El semáforo, los avisos y los contextos se escriben juntos. El trigger de SCRUM-22 registra el historial en la misma transacción. La carga inicial conserva su propia transacción con el aviso correspondiente. Si el recálculo posterior falla, el recálculo diario puede retomarlo.

## Verificación y despliegue

Ejecuta las migraciones en una base de pruebas y corre la suite con el rol PostgreSQL restringido que crea la prueba. Usa una conexión de administración para crear los datos de prueba y el rol temporal.

```sh
npm run prisma:migrate:deploy
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/rls-policies.sql
SCRUM28_TEST_DATABASE_URL="$DIRECT_URL" npm test -- --runInBand src/prisma/rls.postgres.spec.ts
```

Valida en staging con `minera_app` el login, la búsqueda, la matriz, los documentos, los frentes y reportes, el acceso del trabajador y el recálculo. Coordina el despliegue con el equipo. Si una versión anterior de la API sigue sirviendo después de aplicar la migración, sus consultas que omiten el contexto pueden devolver resultados vacíos hasta que arranque la versión actualizada.

El seed usa `SEED_ADMIN_PASSWORD` y conserva la contraseña del administrador existente. Guarda las credenciales fuera del repositorio. [SCRUM-28](https://fabianandrealv852.atlassian.net/browse/SCRUM-28)
