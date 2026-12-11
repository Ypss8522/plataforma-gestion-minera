# SCRUM-26 — App móvil del trabajador

Rama `feat/SCRUM-26-pwa-trabajador` sobre `main` en `a9b0bfe`. Historia del Sprint 5, épica SCRUM-9, asignada a Aarón. Implementación y verificación técnica local terminadas. La aceptación de usabilidad queda pendiente de las sesiones con trabajadores. [Ticket de Jira](https://fabianandrealv852.atlassian.net/browse/SCRUM-26)

## Decisiones y alcance

- Cuatro pantallas: ingreso, inicio, documentos y avisos. Los tres estados tienen texto y símbolo visible. Los controles miden al menos 48 px de alto y el texto parte de 18 px. Al cambiar de vista, el foco pasa al título. Los mensajes de carga, error y confirmación se anuncian en una región viva.
- Sitio estático independiente en `src/mobile-web/`, con módulos nativos, manifiesto standalone e iconos PNG 192 y 512, incluido maskable. El build recibe el origen de la API por entorno. Reutiliza las convenciones del panel para fechas, cancelación y respuestas HTTP. El panel y el código de Nest permanecen en sus módulos originales.
- `mi-estado` entrega una fila por documento cargado. El inicio cuenta esas filas por su color persistido. Dos registros del mismo tipo pueden figurar por separado. El resumen describe los documentos registrados; acreditar el 100 % de los requisitos exige conocer la matriz de cada minera y cargo.
- SCRUM-23 ya está integrado en la base de la rama. Los avisos vienen de la bandeja real. La PWA envía al servidor el ID del aviso elegido para marcarlo como leído. La interfaz se limita a consulta y lectura, sin carga de archivos ni suscripción a Web Push.
- JWT y datos privados en memoria. La PWA toma el vencimiento del token, limpia la vista al recibir 401 o salir, cancela peticiones y descarta respuestas tardías. El ingreso permite pegar, autocompletar y mostrar u ocultar la contraseña. El estilo limita el gesto de refresco por desplazamiento.
- El service worker usa recursos públicos enumerados y versionados por contenido. Una versión nueva puede activarse al cerrar la app o al aceptar una actualización que advierte del nuevo ingreso. Las consultas a la API usan red con `no-store`. El modo sin conexión permite abrir la interfaz y reintentar.
- La CSP se genera con el origen de API configurado, scripts y estilos del propio sitio. El sitio carece de dependencias de ejecución, fuentes remotas y analítica. Playwright Core 1.65.2 se instala únicamente en el proyecto de pruebas.

## Archivos y ejecución

| Ruta | Cambio |
|---|---|
| `src/mobile-web/` | Build estático, service worker, interfaz, estilos, manifiesto e iconos. |
| `tests/mobile-web/` | Demo local del contrato HTTP y ocho pruebas de navegador. Dependencia y lockfile independientes del backend. |
| `render.yaml` | Sitio estático, cabeceras y variable pública de compilación. CORS se configura por entorno. |
| `package.json`, `.github/workflows/ci.yml` | Lint de la PWA y trabajo de CI para construirla y probarla con Chromium. |
| `docs/PWA_TRABAJADOR.md` | Guía nueva de ejecución, contrato, privacidad, Android por USB y Render. |
| `docs/USABILIDAD_PWA_TRABAJADOR.md` | Guion nuevo para cinco trabajadores y comprobación en dispositivos físicos. |
| `docs/reportes/2026-12-10-SCRUM-26-pwa-trabajador.md` | Reporte de implementación y verificación. |

La demo se inicia desde la raíz con `node tests/mobile-web/entorno.mjs`. Para el build con API real, la guía indica cómo definir `MOBILE_API_BASE_URL` y añadir el origen exacto del sitio a `CORS_ORIGINS`. [Guía de ejecución](../PWA_TRABAJADOR.md)

## Pruebas y accesibilidad

| Comprobación | Resultado observado |
|---|---|
| `npm run lint` y `npm run lint:mobile` | Ambos finalizaron correctamente. |
| `npm run build` | Nest generó `dist/main.js`; la PWA se compiló por separado en las pruebas de navegador. |
| Jest con PostgreSQL 16 temporal, migraciones y políticas del CI | 291 pruebas aprobadas en 29 suites. |
| `CHROME_BIN=/usr/bin/google-chrome node --test tests/mobile-web/pwa.test.mjs` | 8/8 aprobadas. Cubren textos, símbolos, conteos, filtros, foco, lectura de avisos, cambio de cuenta con respuesta pendiente, salida, vencimiento, 401, autocompletado, mostrar contraseña, modo offline, actualización entre dos builds y rechazo de una cuenta administrativa. |
| Navegador con los módulos reales de autenticación y móvil de Nest y PostgreSQL 16 temporal | Ingresó una trabajadora ficticia, consultó un documento vencido y la bandeja, marcó el aviso, se comprobó `leidaEn` en la base y cerró sesión. La app y la API se sirvieron desde orígenes locales distintos. Este recorrido comprueba integración funcional. |
| Lighthouse 11.7.1 y Chrome 158.0.8127.107 en loopback | Accesibilidad **100/100** en ingreso, inicio, documentos y avisos. PWA **100/100** en navegación inicial. Las vistas autenticadas se midieron en sesión mediante capturas de estado de Lighthouse. Las mediciones usaron la demo con datos ficticios. |
| Chrome móvil emulado | Pantalla de 320 × 640 px, eventos táctiles y CPU ralentizada 6 veces. Pasó ingreso, navegación por documentos y avisos, marcar como leído y salir, sin desborde horizontal en las vistas verificadas. |
| WebKit 27.2 en Linux con perfil de iPhone 13 | Pasó el mismo recorrido. Quedan por verificar Safari en iOS y la instalación en un iPhone físico. |

Se usó Lighthouse 11.7.1 para ofrecer la puntuación PWA solicitada con una versión que incluye esa categoría. Chrome documenta que la evaluación PWA de Lighthouse está obsoleta. La suite también comprueba en navegador la apertura offline, el contenido de la caché y la actualización. La calificación automática de accesibilidad se complementará con lectura de pantalla y usabilidad en los equipos reales. [Documentación de Lighthouse](https://developer.chrome.com/docs/lighthouse/pwa/pwa-cross-browser)

## Riesgos y pendientes de producto

1. **Ingreso en redes compartidas.** El login tiene un límite de cinco solicitudes por minuto. Tras el proxy de Render varios usuarios podrían compartir el límite si llegan con la misma IP efectiva. La interfaz orienta a esperar ante un 429. Queda por verificar el alcance en el entorno de destino.
2. **Alta y recuperación.** Falta acordar quién crea y vincula las cuentas de trabajadores, cómo se entrega el primer acceso y cómo recuperan la contraseña.
3. **Reingreso y conectividad.** En las cinco sesiones, medir tiempo y ayudas al volver a ingresar y recoger qué datos necesitan consultar cuando pierden señal. Cerrar estas decisiones con los resultados observados.
4. **Minimización de datos.** Propuesta al equipo de backend: retirar el DNI de la selección y respuesta de `GET /api/v1/mobile/mi-estado`, previa revisión de sus consumidores. Hoy llega a la pestaña aunque la PWA lo omite en sus vistas y almacenamiento.
5. **Aceptación en campo.** Pendientes las pruebas físicas en Android de gama baja y Safari en iPhone, la instalación desde sus navegadores y la observación de cinco trabajadores de 40 a 60 años. Hay un guion y una ficha en blanco para registrar estos resultados. [Guion de usabilidad](../USABILIDAD_PWA_TRABAJADOR.md)

## Impacto en otros equipos

El panel SCRUM-25 mantiene su publicación y su sesión independientes. Acreditación y SCRUM-23 siguen siendo la fuente de estados y avisos. Despliegue debe configurar el origen público en ambos servicios y probar las peticiones desde el dominio final de la PWA. Esta revisión se ejecutó en local. La ejecución remota de GitHub Actions, el despliegue a Render y la aceptación con usuarios quedan pendientes.

## Integración con el arranque de SCRUM-23

Se integró `origin/main` en `548243c`, que incluye `f97840b`, mediante un commit de merge que conserva el historial de SCRUM-26.

| Archivo en conflicto | Resolución |
|---|---|
| `render.yaml` | Se conservaron las migraciones antes del arranque, las cuatro variables de notificaciones y el corte de activación de `main`. Se dejó `CORS_ORIGINS` con `sync: false`. El sitio estático conserva sus cabeceras y `MOBILE_API_BASE_URL` con `sync: false`. |
| `.github/workflows/ci.yml` | El trabajo `ci` conserva Redis, la compilación previa a la prueba HTTP de arranque y Jest. Se mantuvieron `lint:mobile` y el trabajo de navegador `pwa-trabajador`. |

`.env.example` se incorporó tal como está en `origin/main`, verificado con su identificador de Git. Las dos guías de despliegue detallan la creación del sitio estático y la configuración de ambos orígenes desde el panel de Render.

| Verificación tras el merge | Resultado local |
|---|---|
| `npm run lint` | Correcto. |
| `npm run lint:mobile` | Correcto. |
| `npm run build` | Correcto. Generó `dist/main.js`. La lista de archivos de TypeScript y la salida de Nest excluyeron `src/mobile-web` y `tests/mobile-web`. |
| `npm test -- --runInBand` | 296 pruebas aprobadas en 30 suites con PostgreSQL 16 temporal, migraciones y políticas RLS. La lista de Jest excluyó ambas carpetas de la PWA. |
| `node scripts/probar-arranque.mjs` | HTTP 200 en desarrollo y producción con PostgreSQL y Redis temporales. El script recibió una plantilla sintética en memoria para respetar la restricción sobre archivos `.env*`. El workflow conserva el comando de `main`. |
| `node --test tests/mobile-web/pwa.test.mjs` | 8 de 8 pruebas aprobadas con Chrome local. |
