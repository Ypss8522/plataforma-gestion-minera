# SCRUM-37 · Validación del contenido de los archivos

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-37](https://fabianandrealv852.atlassian.net/browse/SCRUM-37)
- **Rama:** `feat/SCRUM-37-validacion-archivos`
- **Estado:** listo para revisión

## 1. Resumen

La carga verifica la firma binaria del archivo. Si puede identificar un PDF, JPEG o PNG, usa ese formato para nombrar y etiquetar el objeto en R2. El contenido desconocido o rechazado devuelve un `400` antes de guardar el objeto o registrar el documento.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Detección obligatoria | `file-type` debe identificar un formato permitido. Un resultado vacío o un error de detección devuelve `400 TIPO_ARCHIVO_NO_PERMITIDO`. |
| Tipo y extensión | El comando de subida usa el MIME y la extensión detectados. |
| Pruebas | Se suben PDF, JPEG y PNG. Se rechazan HTML, texto, bytes sin formato, GIF, PNG incompleto y un archivo vacío. |
| Descarga | Los objetos nuevos se guardan como adjuntos. La guía explica la diferencia entre las cabeceras de NestJS y las de una descarga directa de R2. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/common/storage/storage.service.ts` | Verifica la firma binaria, informa el error y fija los metadatos de R2. |
| `src/acreditacion/acreditacion.service.ts`, `src/acreditacion/dto/crear-documento.dto.ts` | Conservan el límite y el contrato del POST. El MIME declarado deja de intervenir en la decisión de almacenamiento. |
| `src/acreditacion/carga-documentos.postgres.spec.ts` | Prueba la ruta HTTP y el comando S3 con PostgreSQL local y R2 simulado. |
| `src/panel/acreditacion.mjs`, `docs/SEGURIDAD_BD.md` | Describen el enlace de lectura o descarga y el nuevo comportamiento. |

## 4. Decisiones de diseño

La detección quedó en `StorageService`, junto a la creación del objeto, para que la extensión y el MIME provengan de la misma validación. La cabecera de adjunto se guarda en los metadatos de las nuevas cargas. Un proxy de descarga que agregara `nosniff` tendría que hacerse cargo también de servir los archivos en lugar de R2. [Compatibilidad S3 de Cloudflare R2](https://developers.cloudflare.com/r2/api/s3/api/)

## 5. Seguridad

La firma se comprueba antes del envío a R2. Para los archivos rechazados, la prueba verifica que tampoco se agreguen filas de documento ni se invoque el recálculo. La comprobación identifica el formato y conserva las restricciones de tamaño de SCRUM-36.

## 6. Cómo probarlo

En una base de pruebas migrada, conecta el administrador mediante `DIRECT_URL` y el rol `minera_app` mediante `DATABASE_URL`.

```sh
npm run build
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

## 7. Verificación realizada y límites

Compilación exitosa y 361 pruebas aprobadas en 36 suites con PostgreSQL local y un cliente S3 simulado. La cabecera de descarga se verificó en los metadatos del comando de subida. La entrega binaria desde una instancia real de R2 queda pendiente de comprobar en staging.

## 8. Pendientes y siguientes pasos

- [ ] Tras la fusión, subir un documento ficticio en staging y comprobar la cabecera de la descarga firmada.

## 9. Contexto para otras IAs

Usar el tipo detectado para construir el comando de subida. Mantener la autorización y los límites antes de decodificar, y conservar el código de error del almacenamiento para los fallos que ocurran después de validar el archivo.
