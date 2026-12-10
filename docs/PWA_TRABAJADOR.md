# Mi acreditación minera

La PWA de SCRUM-26 es un sitio estático independiente ubicado en `src/mobile-web/`. El trabajador ingresa con su correo y contraseña, consulta sus documentos registrados y puede marcar avisos como leídos. La letra parte de 18 px. Los controles tienen al menos 48 px de alto.

## Probar en Ubuntu con datos ficticios

Desde la raíz del repo, con Node 22 o posterior, ejecuta:

```sh
node tests/mobile-web/entorno.mjs
```

Abre **http://127.0.0.1:4173**. Para la demo usa `rosa@example.test` o `luis@example.test`, con la contraseña ficticia `solo-demo`. Es un simulador local del contrato HTTP. Genera la web en un directorio temporal, escucha solo en loopback y se detiene con Ctrl+C. Puedes ensayar el cambio de cuenta y el marcado de avisos. Para probar el modo sin conexión, abre la app una vez en línea antes de desconectar.

### Android por USB con la misma demo

Se requieren las herramientas de plataforma de Android (`adb`) en la computadora. Con la demo ejecutándose, conecta el celular por USB, habilita temporalmente la depuración USB y acepta en el teléfono el permiso para esta computadora. En otra terminal:

```sh
adb devices
adb reverse tcp:4173 tcp:4173
adb reverse tcp:4174 tcp:4174
```

En **Chrome del celular** abre **http://127.0.0.1:4173**. El segundo puerto conecta la API ficticia. Puedes instalar desde el menú de Chrome si está disponible. Para la prueba de desconexión por USB retira también el cable: el modo avión por sí solo puede mantener el túnel USB. Para terminar:

```sh
adb reverse --remove tcp:4173
adb reverse --remove tcp:4174
```

Desactiva la depuración USB si ya terminaste. Para iPhone, usa Safari con el sitio de pruebas en HTTPS y una cuenta ficticia. Añade la app desde **Compartir → Añadir a la pantalla de inicio** y repite el recorrido desde el icono.

## Ejecutar con la API local

Con la API en marcha, genera el sitio y sírvelo desde otro proceso:

```sh
MOBILE_API_BASE_URL=http://localhost:3000 node src/mobile-web/build.mjs
python3 -m http.server 3001 --bind 127.0.0.1 --directory src/mobile-web/dist
```

Abre **http://localhost:3001** y usa una cuenta `TRABAJADOR` activa y vinculada. La variable de compilación contiene el **origen** de la API, sin ruta, credenciales ni parámetros. Se exige HTTPS salvo en loopback. El artefacto es público. La compilación usa solo Node y no escribe en el `dist/` de Nest.

## Despliegue en Render y CORS

El Blueprint declara el sitio estático `minera-trabajador`. Configura `MOBILE_API_BASE_URL` en ese sitio con el origen HTTPS del backend. Render ejecuta `node src/mobile-web/build.mjs` y publica `src/mobile-web/dist`. Cambiar la variable requiere recompilar el sitio.

En el servicio **minera-backend**, conserva los orígenes autorizados de `CORS_ORIGINS` y añade el origen HTTPS exacto que Render asigne a la PWA. Separa los valores con comas **sin espacios** y sin barra final. El Blueprint deja esta lista gestionable en el entorno. Para desarrollo añade el origen local que realmente abras (localhost y 127.0.0.1 son orígenes distintos). Verifica login, consulta y marcado de avisos tras aplicar la configuración. [Referencia de Blueprints de Render](https://render.com/docs/blueprint-spec)

## Contrato y privacidad

| Operación | Uso en la PWA |
|---|---|
| `POST /api/v1/auth/login` | Envía correo y contraseña; admite únicamente la cuenta de trabajador en la interfaz. |
| `GET /api/v1/mobile/mi-estado` | Selecciona primer nombre para el saludo y tipo, semáforo persistido y vencimiento para las fichas. Cuenta filas por estado. |
| `GET /api/v1/mobile/mis-notificaciones?page=N&limit=20` | Bandeja paginada. Presenta tipo, estado, vencimiento y lectura. |
| `PATCH /api/v1/mobile/mis-notificaciones/:id/leida` | Usa el ID del aviso seleccionado. El servidor responde 204. |

El servidor obtiene el trabajador del JWT. El cliente omite el DNI y los identificadores personales de la pantalla. La sesión vive en memoria y termina al salir, recargar, vencer el JWT (8 h en el backend actual) o recibir 401 en una ruta protegida. El gestor de contraseñas del navegador puede autocompletar el ingreso. El cierre cancela peticiones y elimina la vista y el estado privados de la PWA.

El service worker precarga una lista cerrada de recursos públicos con una versión derivada del contenido. Las solicitudes de datos usan red y `no-store`. Tras perder señal, la app ofrece reintentar. Al detectar una versión nueva, ofrece **Actualizar ahora** y avisa que se pedirá ingresar otra vez. Al cerrar todas las ventanas, el navegador también puede activar la versión pendiente. El manifiesto permite abrirla como aplicación independiente. La política CSP limita scripts y estilos al propio sitio y la conexión de datos al origen configurado. La PWA no incorpora analítica, fuentes remotas ni SDK de terceros.

## Verificación automática

Desde la raíz:

```sh
npm ci --prefix tests/mobile-web
node tests/mobile-web/node_modules/playwright-core/cli.js install --with-deps chromium
node --test tests/mobile-web/pwa.test.mjs
npm run lint:mobile
```

Con Chrome ya instalado puedes omitir la descarga del navegador y ejecutar `CHROME_BIN=/usr/bin/google-chrome node --test tests/mobile-web/pwa.test.mjs`. Las pruebas construyen el sitio y levantan dos orígenes locales. La suite Jest del backend conserva su comando habitual. Consulta la medición de Lighthouse en el reporte SCRUM-26 y el recorrido en `docs/USABILIDAD_PWA_TRABAJADOR.md`.
