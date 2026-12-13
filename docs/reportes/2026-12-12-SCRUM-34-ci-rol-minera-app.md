# SCRUM-34 — RLS en CI con el rol de aplicación

- **Fecha** 2026-12-12
- **Jira** SCRUM-34, épica SCRUM-5
- **Rama** `feat/SCRUM-34-ci-rol-minera-app`
- **Estado** Listo para revisión técnica.

## 1. Resumen

CI usa conexiones distintas para preparar la base y ejecutar la API. Las siete suites PostgreSQL pasan directamente por `minera_app`, el mismo rol configurado para la aplicación. Una auditoría de solo lectura verifica el rol, el estado efectivo de RLS, las políticas y los privilegios.

## 2. Criterios de aceptación

| Criterio | Evidencia |
| --- | --- |
| RLS versionado | Se comprobaron en una base recién migrada las seis tablas protegidas y las 15 políticas de SCRUM-22, 23, 28 y 32. |
| Conexión del CI | CI provisiona `minera_app` antes de migrar. Las migraciones y los datos de prueba usan la conexión de administración. |
| Casos de denegación | Se probaron contexto ausente, vacío y desconocido, aislamiento del trabajador y alta de documentos fuera de ámbito. |
| Staging | Se verificaron las seis tablas y las 15 políticas con la conexión de la aplicación, en una transacción de solo lectura. |

## 3. Archivos

- `.github/workflows/ci.yml` y `prisma/ci-minera-app.sql` provisionan las conexiones de CI.
- `prisma/verificar-rls.sql` audita las políticas y los permisos efectivos.
- Las suites `*.postgres.spec.ts` usan ambas conexiones.
- `docs/SEGURIDAD_BD.md` documenta el procedimiento de verificación.

## 4. Decisiones de diseño

Se reutilizan las migraciones existentes. SCRUM-34 verifica todas las políticas RLS ya definidas en el repositorio. La definición de nuevas reglas por empresa sigue en SCRUM-35.

## 5. Seguridad

La auditoría exige `minera_app` sin bypass, privilegios administrativos ni propiedad de tablas protegidas. Comprueba que el rol carezca de permiso para truncarlas. En staging se ejecutó en modo de solo lectura.

## 6. Cómo probarlo

En una base de pruebas descartable, ejecutar `prisma/ci-minera-app.sql` con la conexión de administración antes de `npm run prisma:migrate:deploy`. Ejecutar la auditoría y las suites PostgreSQL con las dos conexiones. [Guía de seguridad](../SEGURIDAD_BD.md)

## 7. Verificación realizada y alcance

- Pasaron 328 pruebas en 33 suites con PostgreSQL local.
- Las ocho migraciones se aplicaron con una cuenta administradora. La auditoría pasó con `minera_app` y rechazó la conexión administradora.
- La compilación y `git diff --check` pasaron. También se ejecutó la auditoría en staging sin modificar datos.

## 8. Pendientes

- [ ] Revisar el PR y comprobar el resultado del workflow en GitHub.

## 9. Contexto para mantenimiento

Actualiza el inventario de `prisma/verificar-rls.sql` al versionar una política nueva. Usa siempre la conexión restringida al probar comportamiento de la API.
