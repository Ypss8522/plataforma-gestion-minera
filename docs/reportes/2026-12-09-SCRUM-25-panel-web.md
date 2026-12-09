# SCRUM-25 — Panel web con tematización por minera

- **Fecha** 2026-12-09
- **Jira** SCRUM-25, épica SCRUM-9. Responsable Fabian Andre Alvarez Llave.
- **Rama** `feat/SCRUM-25-panel-web`
- **Estado** Implementación local en revisión técnica.

## 1. Resumen

El backend sirve el panel en `/panel/`. El panel usa el login y el JWT existentes y presenta los flujos de acreditación, programación de frentes y reportes según el rol.

## 2. Criterios de aceptación

| Criterio | Implementación |
| --- | --- |
| Login, búsqueda por apellido, semáforo, documentos y matriz | RR. HH. y administración buscan por apellido, consultan el semáforo, cargan documentos y consultan la matriz. Operaciones y Gerencia consultan la matriz desde una búsqueda por competencia, conforme a los permisos de la API. |
| Programación de frentes con alertas | Operaciones, Gerencia y administración crean y editan frentes, asignan personal y pueden editar o retirar asignaciones. Un bloqueo de acreditación muestra los vencimientos y faltantes antes de solicitar el motivo de una asignación excepcional. RR. HH. consulta la programación y cobertura. |
| Reportes con gráficos | Gerencia y administración consultan personal al 100 %, distribución y tiempo de habilitación. El histórico, el avance promedio, la distribución por cargo y las fechas aparecen cuando la API devuelve el contrato de SCRUM-22. |
| Tematización por minera | El selector usa `tema.colorHex` y `tema.modo` cuando están configurados. Usa el color primario como alternativa y aplica la paleta azul de Antapacay y la naranja de Las Bambas a partir del catálogo. |
| Diseño adaptable | Los formularios se reorganizan con el ancho disponible. Las tablas que requieren espacio adicional desplazan su propio contenedor y los gráficos tienen tablas accesibles. |

## 3. Archivos

| Ruta | Cambio |
| --- | --- |
| `src/panel/` | Interfaz, cliente HTTP, navegación por rol, acreditación, programación, reportes y estilos. |
| `src/main.ts`, `nest-cli.json` | Publicación local de los recursos desde NestJS y límite de JSON para la carga de documentos. |
| `src/acreditacion/acreditacion.service.ts` | Cálculo del tamaño de la carga sin contar el relleno de Base64. |
| `src/operaciones/operaciones.controller.ts` | Ruta de búsqueda por competencia bajo `/api/v1/operaciones/trabajadores/`, que evita la coincidencia con el parámetro `:id` de RR. HH. |

## 4. Decisiones de diseño

- El panel usa módulos web nativos y el origen del backend. El build de Nest copia los archivos a `dist/panel`.
- El tema se aplica al seleccionar una minera. Se ajusta el contraste para texto blanco en botones y se mantienen colores de semáforo independientes de la minera.
- Los reportes reconocen la respuesta disponible en el servidor. Con el contrato anterior se muestra el alcance del reporte vigente y se deshabilita el filtro por fechas.
- El límite de JSON se amplía solo en `POST /api/v1/documentos` para permitir la codificación Base64 de archivos de hasta 10 MB.

## 5. Seguridad

Nest mantiene los permisos de las APIs. La sesión se guarda en la pestaña y se elimina al cerrar sesión o recibir un error de autenticación. Los valores recibidos de la API se escapan para mostrarlos y la lectura de archivos utiliza el enlace firmado del backend.

## 6. Cómo probarlo

Con PostgreSQL, Redis y las variables de entorno del backend configurados, ejecutar:

```sh
npm run prisma:generate
npm run prisma:migrate:deploy
npm run build
npm run start:prod
```

Abrir `http://localhost:3000/panel/` e iniciar sesión con una cuenta de RR. HH., Operaciones o Gerencia. Para la variante con histórico, usar una API con SCRUM-22 presente y su migración aplicada.

## 7. Verificación realizada y alcance

- Pasaron 283 pruebas en 28 suites con una base PostgreSQL limpia. También pasaron la compilación y ESLint para los archivos TypeScript modificados. El build incluye los módulos y estilos del panel.
- Chromium verificó los recorridos de RR. HH., Operaciones y Gerencia a 1366 y 390 píxeles. Se probó el login, la búsqueda, el semáforo, la matriz, la carga de un PDF de 200 KiB y el enlace firmado. También se probó la creación de un frente, el bloqueo por vencimiento, su autorización con motivo y la edición y retiro de un miembro.
- Se probaron ambos temas y los reportes vigentes con la API actual. La prueba se repitió con SCRUM-22 y su migración en una copia local para verificar los reportes históricos y el filtro por fechas.
- Se usaron datos sintéticos y un receptor de archivos local en lugar de R2.

## 8. Pendientes

- [ ] Integrar el PR #26 y comprobar los reportes históricos con el backend de destino antes del despliegue.
- [ ] Publicar y revisar el PR de SCRUM-25.

## 9. Contexto para mantenimiento

El selector de minera es compartido entre las secciones. Los permisos que aparecen en pantalla acompañan a los roles de los endpoints. La API de programación determina y registra las excepciones documentales.
