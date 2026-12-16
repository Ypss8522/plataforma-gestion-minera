# SCRUM-33 · Limpieza de cargas fallidas en R2

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-33](https://fabianandrealv852.atlassian.net/browse/SCRUM-33)
- **Rama:** `feat/SCRUM-33-limpieza-r2`
- **Estado:** listo para revisión

## 1. Resumen

Si una carga guardó el archivo en R2 y falla la escritura del documento o de su aviso inicial en PostgreSQL, la API intenta borrar ese objeto. Un comando de conciliación permite identificar archivos antiguos sin una referencia en la base de datos.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| INSERT fallido | La API solicita el borrado del mismo objeto y conserva el error que originó la reversión. |
| Escritura confirmada | El objeto queda disponible para el documento guardado, incluso si falla el recálculo posterior. |
| Fallo al borrar o confirmación incierta | La API registra una huella SHA-256 del objeto. El comando de solo lectura compara los objetos con la tabla de documentos. |
| Verificación | Pruebas unitarias de compensación y conciliación, prueba HTTP del rollback y verificación del comando con PostgreSQL local y S3 simulado. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/acreditacion/acreditacion.service.ts` | Intenta compensar solo una escritura que falló antes de preparar su confirmación. |
| `src/common/storage/storage.service.ts` | Añade el borrado del archivo de la carga y el listado paginado de documentos. |
| `scripts/reconciliar-documentos-r2.ts`, `src/common/storage/huella-objeto.ts` | Detectan referencias ausentes y usan una huella compatible con los registros de la API. |
| `src/acreditacion/acreditacion.service.spec.ts`, `src/acreditacion/carga-documentos.postgres.spec.ts`, `src/common/storage/reconciliar-documentos-r2.spec.ts` | Cubren el INSERT fallido, la reversión posterior, la conservación de objetos y el informe. |

## 4. Decisiones de diseño

La compensación conserva el orden de carga y escritura existente. Si la conexión se pierde al confirmar la transacción, se conserva el objeto para evitar dejar un documento persistido sin archivo. La conciliación considera candidatos los objetos de más de 24 horas para apartar las cargas recientes.

## 5. Seguridad

Los registros de compensación y el informe usan la huella de la clave. El script requiere una conexión administradora de PostgreSQL para que el aislamiento RLS por empresa no produzca coincidencias incompletas. La comparación usa las referencias de todos los documentos visibles desde esa conexión.

## 6. Cómo probarlo

En una base de pruebas migrada, usa `DIRECT_URL` para el administrador y `DATABASE_URL` para `minera_app`.

```sh
npm run build
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

Para ejecutar el informe en el entorno correspondiente, prepara las variables de R2 junto con `DIRECT_URL` y ejecuta `npm run documentos:reconciliar`. [Guía de conciliación](../SEGURIDAD_BD.md#conciliar-objetos-de-documentos-en-r2)

## 7. Verificación realizada y límites

Compilación exitosa y 370 pruebas aprobadas en 37 suites con PostgreSQL local. El comando recorrió dos páginas de un servidor S3 simulado, detectó un objeto sin referencia y rechazó la conexión con `minera_app`. La revisión con objetos reales y los permisos de la cuenta de R2 de staging quedan pendientes.

## 8. Pendientes y siguientes pasos

- [ ] Ejecutar el informe de solo lectura en staging y verificar que las credenciales de la API puedan borrar el objeto de una carga fallida.

## 9. Contexto para otras IAs

La compensación comienza una vez que existe una clave generada por una carga autorizada. Mantén el recálculo y la firma de lectura fuera de ese bloque. Si la confirmación queda incierta, conserva el archivo y usa el informe para revisar la relación con PostgreSQL.
