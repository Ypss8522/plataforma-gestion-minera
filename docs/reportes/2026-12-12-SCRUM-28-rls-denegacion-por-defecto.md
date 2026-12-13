# SCRUM-28 — Denegación por defecto en RLS

- **Fecha** 2026-12-12
- **Jira** SCRUM-28, épica SCRUM-5
- **Rama** `feat/SCRUM-28-rls-denegacion-por-defecto`
- **Estado** Listo para revisión técnica.

## 1. Resumen

La migración cierra por defecto la lectura en `documento`, `trabajador` y `trabajador_estado_contexto`. Los accesos que todavía consultaban estas tablas o sus relaciones directamente ahora pasan el contexto del usuario en la transacción que ejecuta la consulta.

## 2. Criterios de aceptación

| Criterio | Verificación |
| --- | --- |
| Sin rol o con rol vacío | Las tres tablas devuelven cero filas. |
| Trabajador | Cada trabajador ve solo sus filas en las tres tablas. La prueba cambia el identificador y comprueba que la transacción siguiente carece de acceso. |
| Roles internos | RR. HH., Operaciones, Gerencia y administración pueden leer con su contexto explícito. |
| Worker | `SISTEMA_NOTIFICACIONES` conserva acceso de lectura y sus permisos de escritura existentes. Se ejecutaron las pruebas de recálculo y notificaciones con un rol restringido. |
| Automatización y documentación | CI ejecuta la suite RLS con un rol temporal `NOBYPASSRLS`. La documentación explica el ámbito y el despliegue. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `prisma/migrations/20261212160000_scrum_28_rls_denegacion_por_defecto/` | Activa RLS y reemplaza las tres políticas de lectura. |
| `prisma/rls-policies.sql` | Verifica las políticas instaladas por la migración. |
| `src/prisma/prisma.service.ts` | Establece valores parametrizados y locales a la transacción. |
| `src/acreditacion/`, `src/operaciones/` | Propaga el actor a las consultas de tablas protegidas. |
| `src/prisma/rls.postgres.spec.ts`, `.github/workflows/ci.yml` | Prueba las tres tablas y los escenarios de acceso con un rol restringido. |
| `docs/SEGURIDAD_BD.md`, `docs/CI_CD.md`, `README.md` | Instala RLS mediante migraciones y documenta su verificación. |

## 4. Decisiones de diseño

Se mantiene el alcance de lectura que la aplicación necesita para los roles internos. La política por empresa se trata en SCRUM-35. Los permisos de escritura se conservan. Los catálogos que consultan referencias protegidas pasan el contexto al comprobar si un registro se puede eliminar.

## 5. Seguridad

La identidad de un trabajador debe coincidir con el dato de la fila. Un rol ausente o desconocido no recibe filas. Las variables de contexto se escriben con parámetros y quedan acotadas a la transacción. La cuenta de conexión de la API debe seguir siendo `NOBYPASSRLS`.

## 6. Cómo probarlo

```sh
npm run build
npm run prisma:migrate:deploy
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/rls-policies.sql
SCRUM28_TEST_DATABASE_URL="$DIRECT_URL" npm test -- --runInBand src/prisma/rls.postgres.spec.ts
```

## 7. Verificación realizada y alcance

- Pasaron 306 pruebas en 31 suites, incluidas las pruebas PostgreSQL de RLS, reportes, recálculo y notificaciones.
- Aplicaron las siete migraciones en una base limpia. También se ensayó la actualización desde las políticas anteriores instaladas manualmente.
- Con la API usando `minera_app` sin bypass, Chromium verificó búsqueda, matriz, carga y lectura de documentos, programación y reportes. Se usaron datos sintéticos y un receptor de archivos local.

## 8. Pendientes

- [ ] Revisar el PR y verificar el despliegue en staging con el usuario de conexión de la aplicación.
- [ ] Coordinar el despliegue con la versión actualizada de la API.

## 9. Contexto para mantenimiento

Una lectura de estas tablas o de sus relaciones debe usar el cliente de `withRlsContext`. El SQL de verificación puede seguir ejecutándose en procedimientos existentes después de migrar. El worker define su contexto propio porque carece de sesión de usuario.
