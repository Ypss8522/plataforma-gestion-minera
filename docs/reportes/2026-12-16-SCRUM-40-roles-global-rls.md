# SCRUM-40 · Autorización global y contexto RLS

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-40](https://fabianandrealv852.atlassian.net/browse/SCRUM-40)
- **Rama:** `feat/SCRUM-40-roles-global`
- **Estado:** listo para revisión

## 1. Resumen

Todas las rutas de la API pasan por `RolesGuard` después de verificar el JWT. Las rutas deben declarar roles permitidos o marcarse como públicas. El contexto de PostgreSQL valida el rol y los identificadores antes de pasarlos a `set_config` como parámetros de la transacción.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Autorización global | `APP_GUARD` aplica `RolesGuard` después de `JwtAuthGuard`. Un usuario con sesión recibe `403` si la ruta carece de una declaración de acceso. |
| Inventario de rutas | Una prueba recorre los módulos de la API y comprueba que cada ruta declara roles o usa `@Public()`. |
| Contexto RLS | `withRlsContext` conserva la consulta parametrizada y valida los valores antes de abrir la transacción. |
| Regresiones | Pruebas HTTP de acceso público, rutas sin roles y titularidad móvil. Las suites existentes comprueban carga de documentos, roles, reportes, administración y notificaciones. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/app.module.ts`, `src/common/guards/roles.guard.ts` | Registran y aplican el guard global. |
| Controladores de acreditación, gerencia, móvil y operaciones | Conservan los roles declarados y usan el guard global. |
| `src/prisma/prisma.service.ts`, `src/notificaciones/notificaciones.config.ts` | Validan el contexto RLS y comparten la constante del rol interno. |
| `src/autorizacion-http.spec.ts`, `src/prisma/rls.postgres.spec.ts` | Verifican la autorización HTTP y los parámetros de sesión en la base de datos. |
| `docs/SEGURIDAD_BD.md` | Documenta la declaración de acceso y el contexto de la transacción. |

## 4. Decisiones de diseño

La rama parte de SCRUM-36 porque ambos cambios intervienen en la carga de documentos. Se conservó `set_config` con parámetros de Prisma, que ya estaba en la base de la rama. Los identificadores admiten texto porque las columnas existentes almacenan texto.

## 5. Seguridad

El rol del JWT debe coincidir con la declaración de la ruta. El guard móvil aplica además la titularidad y el disparador de notificaciones verifica su propio secreto. Los parámetros de RLS se configuran solo durante la transacción que los usa.

## 6. Cómo probarlo

Usa PostgreSQL de pruebas con las migraciones aplicadas. Configura `DIRECT_URL` para el administrador y `DATABASE_URL` para `minera_app`.

```sh
npm run build
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

## 7. Verificación realizada y límites

Compilación exitosa y 350 pruebas aprobadas en 35 suites con PostgreSQL local y el rol `minera_app`. La verificación de despliegue en staging queda pendiente.

## 8. Pendientes y siguientes pasos

- [ ] Fusionar primero SCRUM-36. Después actualizar la base del PR de SCRUM-40 a `main` y revisar CI.

## 9. Contexto para otras IAs

Declara `@Roles` o `@Public()` al añadir una ruta. Conserva el orden de los guards globales para que `RolesGuard` reciba el actor autenticado. Usa el cliente de la transacción para las consultas que dependen de RLS.
