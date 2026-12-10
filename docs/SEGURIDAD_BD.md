# Seguridad de la base de datos

## Roles
- `postgres`: solo migraciones (`DIRECT_URL`, puerto 5432). Puede saltarse RLS.
- `minera_app`: runtime de la app (`DATABASE_URL`, puerto 6543). `NOBYPASSRLS`,
  solo SELECT/INSERT/UPDATE/DELETE. No crea ni modifica tablas.

## Crear el rol (una vez por base de datos)
Ver el script en esta sección; la contraseña se define fuera del repo.
CREATE ROLE minera_app LOGIN PASSWORD '<definir>' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO minera_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO minera_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO minera_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO minera_app;

## Verificación (resultado del 2026-10)
- Trabajador: ve solo sus filas.
- RRHH/Operaciones/Gerencia: ven todo.
- Sin contexto (app.rol vacío): ve todo. Riesgo conocido: la protección del
  trabajador depende de usar withRlsContext() en el módulo mobile.

## Credenciales
- El seed lee SEED_ADMIN_PASSWORD y no sobrescribe un admin existente.
- Nunca commitear .env ni contraseñas en docs.

## Escritura de trabajadores

La migración de SCRUM-16 agrega políticas `INSERT` y `UPDATE` sobre `trabajador` para `RRHH` y `SUPER_ADMIN`. La API establece `app.rol` y el resto del contexto del JWT en cada transacción de CRUD e importación. La baja usa `UPDATE` y conserva los datos vinculados. En una instalación nueva también se debe aplicar el SQL de RLS indicado en la guía de instalación para habilitar las políticas. Consulta la [guía de carga](CARGA_TRABAJADORES.md).

## Escritura del contexto de acreditación

El recálculo de acreditación usa el contexto interno `SISTEMA_NOTIFICACIONES`. La migración de seguimiento de SCRUM-23 habilita RLS en `trabajador_estado_contexto`, conserva la política de lectura existente y permite INSERT y UPDATE únicamente a ese contexto interno. El script manual puede aplicar el resto de las políticas de lectura sin duplicar la política del contexto.

El recálculo serializa el trabajo del mismo trabajador. El semáforo de sus documentos, los avisos y los contextos se escriben dentro de una transacción. El trigger de SCRUM-22 escribe el historial de acreditación en esa misma transacción. Una carga inicial conserva su propia transacción con el aviso correspondiente. Si el recálculo posterior falla, el error queda registrado sin datos personales y el diario puede volver a procesar al trabajador.

SCRUM-28 incluye `documento`, `trabajador` y `trabajador_estado_contexto` en su cambio general de políticas de lectura y contexto. Al activar denegación por defecto debe conservar el acceso de `SISTEMA_NOTIFICACIONES` a los datos requeridos por el recálculo y las escrituras limitadas a ese contexto. [SCRUM-28](https://fabianandrealv852.atlassian.net/browse/SCRUM-28)
