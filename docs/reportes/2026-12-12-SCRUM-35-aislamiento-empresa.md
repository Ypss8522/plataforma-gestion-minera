# SCRUM-35 · Aislamiento por empresa

- **Fecha:** 2026-12-12
- **Jira:** [SCRUM-35](https://fabianandrealv852.atlassian.net/browse/SCRUM-35)
- **Rama:** `feat/SCRUM-35-aislamiento-empresa`
- **Estado:** listo para revisión

## 1. Resumen

RR. HH., Operaciones y Gerencia consultan los datos de su empresa. PostgreSQL aplica el ámbito a expedientes, programación y reportes, incluso si dos empresas operan en la misma minera. Superadministración conserva acceso global y las asignaciones de personal verifican el contrato activo y la pertenencia del trabajador.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Aislamiento por rol y empresa | El ámbito se obtiene del JWT y se instala como contexto de la transacción que ejecuta cada consulta. |
| Expedientes y carga masiva | RLS filtra búsqueda, detalle y cambios. La API valida la empresa solicitada antes de procesar la carga masiva. |
| Frentes, convoyes y programación | La empresa titular y su relación activa con la minera determinan dónde puede programar personal. |
| Reportes de Gerencia | Los agregados, el historial y los exportes consultan los datos visibles para la empresa del actor. |
| Pruebas y documentación | Pruebas HTTP con dos empresas y una minera compartida. La guía de seguridad describe roles, auditoría y revisión de datos históricos. |

## 3. Archivos

| Nuevos | Función |
| --- | --- |
| `prisma/migrations/20261212190000_scrum_35_aislamiento_empresa/migration.sql` | Añade la empresa titular, migra datos históricos y define las políticas RLS. |
| `src/operaciones/ambito-programacion.ts` | Resuelve la empresa que solicita programar y valida las asignaciones. |
| `src/operaciones/aislamiento-empresa.postgres.spec.ts` | Prueba los permisos por HTTP contra PostgreSQL. |

| Modificados | Cambio |
| --- | --- |
| `prisma/schema.prisma`, `prisma/verificar-rls.sql` | Relaciones, código de convoy único por empresa y auditoría de políticas. |
| `src/acreditacion/`, `src/gerencia/`, `src/operaciones/`, `src/prisma/` | Pasan el actor a las consultas protegidas y ajustan las pruebas al ámbito de su empresa. |
| `docs/SEGURIDAD_BD.md` | Describe permisos, verificaciones y tratamiento de datos históricos. |

## 4. Decisiones de diseño

`EmpresaMinera` autoriza programar en una minera. La titularidad del frente o del convoy determina quién puede leerlo. Los datos históricos con personal de una sola empresa mantienen ese titular. Si el registro está vacío, se atribuye al único contratista activo cuando puede identificarse. Los casos mezclados o ambiguos quedan visibles para Superadministración.

## 5. Seguridad

La API y RLS validan el ámbito para escrituras. RLS protege también las lecturas y relaciones usadas por los reportes. La carga de documentos de RR. HH. y Operaciones devuelve el mismo `404` para expedientes ajenos e inexistentes. Las rutas de Superadministración verifican la empresa del trabajador al programar personal.

## 6. Cómo probarlo

En una base de pruebas migrada, configura `DIRECT_URL` para el administrador y `DATABASE_URL` para `minera_app`.

```sh
npm run build
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f prisma/verificar-rls.sql
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

La auditoría debe encontrar 12 tablas protegidas y 38 políticas. La suite HTTP debe permitir las operaciones autorizadas y bloquear el acceso cruzado entre empresas.

## 7. Verificación realizada y límites

- Compilación exitosa y 333 pruebas aprobadas en 34 suites con PostgreSQL 18 local y el rol de aplicación `minera_app`.
- Auditoría con 12 tablas protegidas y 38 políticas.
- Migración verificada con ocho frentes y convoyes ficticios anteriores al cambio. Se comprobó la atribución por miembros y por contratista activo único, además de los casos mixtos y ambiguos.
- La migración se verificó localmente. La comprobación en staging y los datos reales quedan pendientes.

## 8. Pendientes y siguientes pasos

- [ ] Auditar la migración en staging y revisar con administración los registros sin empresa.

## 9. Contexto para otras IAs

Usar el cliente de la transacción de `withRlsContext` para las consultas protegidas. Mantener la empresa del actor al generar reportes y exportes. Las altas de Superadministración con varias empresas activas y sin empresa en sesión requieren enviar `empresaId` a la API.
