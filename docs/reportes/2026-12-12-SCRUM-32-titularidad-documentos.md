# SCRUM-32 — Titularidad y empresa en la carga de documentos

- **Fecha** 2026-12-12
- **Jira** SCRUM-32, épica SCRUM-5
- **Rama** `feat/SCRUM-32-titularidad-documentos`
- **Estado** Listo para revisión técnica.

## 1. Resumen

La API comprueba el alcance del usuario y la existencia del trabajador antes de enviar un archivo a R2. PostgreSQL comprueba la titularidad al insertar el documento y su aviso inicial.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Trabajo por empresa | RR. HH. y Operaciones cargan solo en expedientes de su empresa. |
| Titularidad y roles | Trabajador carga en su expediente. Superadministración puede cargar en cualquier empresa. Gerencia conserva sus permisos de consulta. |
| Errores HTTP | El acceso fuera de alcance devuelve 403. Un trabajador inexistente devuelve 404 cuando el actor tiene permiso para consultar ese expediente. Ninguno de esos rechazos llama a R2. |
| RLS para altas | El documento y el aviso inicial comparten una comprobación de titularidad que se ejecuta con el rol de conexión de la aplicación. |
| Pruebas | Se usan el controlador HTTP, JWT y PostgreSQL con un rol restringido. Se verifican altas y avisos permitidos, rechazos antes de tocar almacenamiento y denegación de inserciones directas. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/acreditacion/acreditacion.controller.ts`, `src/acreditacion/acreditacion.service.ts` | Habilitan Operaciones para la carga acotada a empresa y comprueban el expediente antes de la subida. |
| `prisma/migrations/20261212180000_scrum_32_titularidad_carga_documentos/` | Aplica la regla de titularidad a las políticas de alta de documentos y avisos. |
| `src/acreditacion/carga-documentos.postgres.spec.ts`, `.github/workflows/ci.yml` | Verifican el permiso por rol, la respuesta HTTP y la política con PostgreSQL. |
| `docs/SEGURIDAD_BD.md` | Describe el permiso de carga y el tratamiento de errores. |

## 4. Decisiones de diseño

El alcance se obtiene del JWT y de la empresa del trabajador registrada en PostgreSQL. El endpoint de carga habilita a Operaciones. La interfaz existente sigue habilitando la carga para RR. HH. y administración. El procesamiento de objetos huérfanos ante fallos posteriores a una subida corresponde a SCRUM-33.

## 5. Seguridad

La política de RLS aplica a la escritura aunque un llamador omita la comprobación de la API. Un trabajador que presenta un identificador ajeno recibe 403 sin consultar si el expediente existe.

## 6. Cómo probarlo

Con una conexión de administración apuntando a PostgreSQL de pruebas:

```sh
npm run prisma:migrate:deploy
SCRUM32_TEST_DATABASE_URL="$DIRECT_URL" npm test -- --runInBand src/acreditacion/carga-documentos.postgres.spec.ts
npm run build
```

## 7. Verificación realizada y alcance

- Pasaron 327 pruebas en 33 suites. Las 17 pruebas nuevas cubren altas permitidas, rechazos HTTP sin llamadas a R2 e inserciones directas denegadas en ambas tablas.
- Las ocho migraciones se aplicaron en una base PostgreSQL temporal. La suite SCRUM-32 ejecutó las operaciones de la API con un rol `NOBYPASSRLS` y almacenamiento simulado.
- Pasaron la compilación, ESLint para el código de producción modificado y `git diff --check`.

## 8. Pendientes

- [ ] Revisar el PR y verificar la migración con el rol de conexión de la aplicación en staging.

## 9. Contexto para mantenimiento

Las políticas de alta de `documento` y `notificacion_vencimiento` comparten la función `puede_cargar_documento`. El contexto de sistema que registra avisos durante el recálculo conserva su política propia.
