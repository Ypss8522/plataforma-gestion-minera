# SCRUM-36 · Autenticar antes de leer la carga de documentos

- **Fecha:** 2026-12-16
- **Jira:** [SCRUM-36](https://fabianandrealv852.atlassian.net/browse/SCRUM-36)
- **Rama:** `feat/SCRUM-36-autenticar-antes-de-cargar`
- **Estado:** listo para revisión

## 1. Resumen

`POST /api/v1/documentos` exige un JWT válido y un rol permitido antes de leer el cuerpo. Conserva el envío JSON con Base64 del panel y devuelve `413` al superar el tamaño máximo del archivo o del cuerpo.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Límite por tipo | 10 MiB para PDF, JPEG y PNG. Hasta 14 MiB para el JSON completo. |
| Autenticación previa | El parser de carga se ejecuta en un interceptor después de los guards. |
| Error claro | `413 ARCHIVO_MUY_GRANDE` para el archivo decodificado y `413 CUERPO_DOCUMENTO_MUY_GRANDE` para el cuerpo. |
| Pruebas por HTTP | Archivos justo por debajo, exactamente en el límite y justo por encima. Rechazo temprano para token ausente o inválido y para rol sin permiso. |
| Memoria | Medición con solicitudes concurrentes sobre la API compilada con el presupuesto de Render Free. |
| Documentación | [Límites de carga y respuestas](../SEGURIDAD_BD.md#límites-de-post-apiv1documentos). |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/main.ts`, `src/common/configurar-parsers-http.ts` | Configuran los parsers ordinarios y omiten la ruta de alta de documentos. |
| `src/acreditacion/parsear-carga-documento.interceptor.ts` | Lee la carga tras los guards y convierte los excesos en un `413` documentado. |
| `src/acreditacion/acreditacion.controller.ts`, `src/acreditacion/acreditacion.service.ts`, `src/acreditacion/constants/documentos.constants.ts` | Aplican el parser a la ruta y el límite al archivo decodificado. |
| `src/acreditacion/carga-documentos.postgres.spec.ts`, `src/acreditacion/acreditacion.service.spec.ts` | Cubren autenticación, tamaños límite y permisos de carga. |

## 4. Decisiones de diseño

El interceptor aprovecha el orden de ejecución de NestJS para usar los guards existentes y leer el cuerpo antes de validar el DTO. Se conserva el JSON con Base64 para que los clientes del panel puedan seguir subiendo documentos.

## 5. Seguridad

Una solicitud sin JWT válido recibe `401` y un rol sin permiso de carga recibe `403` antes de que el parser lea el cuerpo. La verificación del expediente sigue usando el ámbito de empresa y la titularidad del trabajador. El límite del JSON se aplica también cuando la solicitud llega por fragmentos sin longitud declarada.

## 6. Cómo probarlo

Ejecuta con PostgreSQL de pruebas ya migrado, usando `DIRECT_URL` para el administrador y `DATABASE_URL` para `minera_app`.

```sh
npm run build
TEST_DATABASE_ADMIN_URL="$DIRECT_URL" TEST_DATABASE_APP_URL="$DATABASE_URL" npm test -- --runInBand
```

Para repetir la medición de memoria en Linux, ejecuta solo el proceso de la API dentro del límite de CPU y memoria:

```sh
systemd-run --user --scope --unit=scrum36-memoria \
  -p MemoryMax=512000000 -p CPUQuota=10% node dist/main.js
```

Usa un expediente y un tipo de documento ficticios en la base de pruebas. Desde otro proceso, envía el mismo PDF de 10 MiB codificado como Base64 en lotes de 1, 4 y 8 solicitudes simultáneas con una cuenta de RR. HH. de esa empresa. Envía un lote de ocho solicitudes sin token. Lee `memory.peak` y `memory.events` en el grupo de control de la API, cuya ruta devuelve `systemctl --user show scrum36-memoria.scope -p ControlGroup --value`.

## 7. Verificación realizada y límites

- Compilación exitosa y 341 pruebas aprobadas en 34 suites con PostgreSQL local y el rol `minera_app`.
- API compilada con Node 24 y `NODE_ENV=production`, PostgreSQL y Redis locales y un servidor local que recibió las subidas en lugar de R2. Se inició sesión con una cuenta de prueba mediante el endpoint real. Solo la API se ejecutó en el grupo de control con 512 MB y 0,1 CPU, los valores de Render Free. [Planes de cómputo de Render](https://render.com/docs/compute-plans)

| Solicitudes simultáneas de 10 MiB | HTTP | Pico acumulado | Tiempo del lote |
| --- | --- | --- | --- |
| 8 sin sesión | 401 | 74 MiB | 0,21 s |
| 1 con sesión | 201 | 130 MiB | 3,29 s |
| 4 con sesión | 201 | 233 MiB | 7,50 s |
| 8 con sesión | 201 | 330 MiB | 13,40 s |

El grupo registró cero eventos de memoria agotada. La medición en staging incorporará la latencia de R2 y el entorno real de Render.

## 8. Pendientes y siguientes pasos

- [ ] Repetir la carga de prueba en staging con la versión fusionada y revisar la memoria desde Render.

## 9. Contexto para otras IAs

Mantener el parser grande en el interceptor de la ruta. Las pruebas que dejan el cuerpo incompleto demuestran que se comprueban la sesión y el rol antes de esperar sus bytes.
