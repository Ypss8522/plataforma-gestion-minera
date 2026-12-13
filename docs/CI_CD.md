# CI/CD — Guía de configuración (Render)

Consulta la [guía de producción](PRODUCCION.md) para seleccionar planes, configurar el monitoreo y realizar los ensayos de recuperación y aceptación.

## Resumen del flujo

```
Feature branch → Pull Request → CI (GitHub Actions) → Merge a main → CD (Render, automático)
```

- **CI**: `.github/workflows/ci.yml`. Corre en cada PR: lint, valida migraciones de Prisma, tests, build y arranque HTTP en desarrollo y producción a partir de las claves declaradas en `.env.example`.
- **CD**: lo hace **Render**, sin workflow adicional. Con `autoDeploy: true` en `render.yaml`, cada push a `main` dispara build + deploy solo.

**IMPORTANTE — estructura del repo:** el código vive en la **raíz del repositorio**
(no dentro de una subcarpeta). Tanto `render.yaml` como `.github/workflows/ci.yml`
asumen esto — ninguno de los dos usa `rootDir`/`working-directory`. Si en algún
momento el proyecto se reorganiza dentro de una subcarpeta, ambos archivos
necesitan actualizarse para apuntar a esa ruta (ver la sección de
Troubleshooting al final, fue exactamente la causa de que el CI se quedara
"Queued" indefinidamente en una versión anterior de este repo).

## Paso a paso — configuración inicial (una sola vez)

### 1. Generar la primera migración de Prisma (en tu máquina)
```bash
docker compose up -d
cp .env.example .env
# Completa los secretos locales indicados en el archivo.
npm install
npm run prisma:migrate
```
Comitea `prisma/migrations/` al repo — sin ella, `migrate deploy` en Render no tiene nada que aplicar.

### 2. Crear los servicios en Render usando el Blueprint
1. https://dashboard.render.com → **New +** → **Blueprint**.
2. Conecta GitHub y selecciona el repo.
3. El Blueprint declara `minera-redis`, `minera-backend` y el sitio estático `minera-trabajador`. PostgreSQL de staging está en Supabase.
4. Completa el entorno del backend. Render solicita los valores con `sync: false` al crear el Blueprint. Para un servicio existente, añádelos manualmente en **Environment** antes de desplegar. [Variables en Blueprints](https://render.com/docs/blueprint-spec#prompting-for-secret-values)

### Variables del despliegue

| Variable | Valor o procedencia |
|---|---|
| `NODE_ENV` | `production` en Render. Activa la validación obligatoria de Resend. |
| `PORT` | Render proporciona el puerto; Nest usa 3000 como alternativa local. |
| `DATABASE_URL` | Conexión de la API a Supabase con `minera_app`, pooler de transacciones en 6543 y `pgbouncer=true`. Secreto. |
| `DIRECT_URL` | Conexión de migraciones con `postgres` en 5432 (directa o pooler en modo sesión). Secreto. |
| `REDIS_HOST`, `REDIS_PORT` | Render los toma del servicio Redis. Valores locales predeterminados: localhost y 6379. |
| `REDIS_PASSWORD` | Opcional. Configurar en Environment si Redis exige autenticación. |
| `JWT_SECRET` | Clave aleatoria generada por Render; conservar su valor entre despliegues. |
| `CORS_ORIGINS` | Orígenes autorizados separados por comas, sin espacios ni barra final. Se gestionan desde Environment de `minera-backend`. El Blueprint ya no los sobrescribe (`sync: false`). |
| `MOBILE_API_BASE_URL` | Origen HTTPS del backend. Se configura desde Environment del sitio estático `minera-trabajador` antes de compilar. |
| `STORAGE_ENDPOINT`, `STORAGE_BUCKET` | Endpoint S3 compatible y nombre del bucket R2. |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | Credenciales de almacenamiento configuradas en Environment. |
| `STORAGE_SIGNED_URL_EXPIRY_SECONDS` | 300 segundos para los enlaces firmados. |
| `NOTIFICACIONES_ACTIVAS_DESDE` | Instante ISO con zona. El valor visible del Blueprint es el 10 de diciembre de 2026 a medianoche de Lima. Conservar el corte acordado en bases ya activas. |
| `NOTIFICACIONES_CRON_SECRET` | Secreto aleatorio de al menos 32 caracteres, compartido con el disparador externo. |
| `RESEND_API_KEY`, `RESEND_FROM` | Clave de Resend y remitente del dominio verificado. Ambos se configuran manualmente en producción. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Solo para el seed manual. El seed exige una contraseña de al menos 12 caracteres; el despliegue ordinario no ejecuta el seed. |

### Despliegue de la PWA

1. Crea `minera-trabajador` como sitio estático desde el Blueprint. Render ejecuta `node src/mobile-web/build.mjs` y publica `src/mobile-web/dist`.
2. En **Environment** del sitio estático, carga `MOBILE_API_BASE_URL` con el origen HTTPS del backend y recompila.
3. En **Environment** del backend, conserva los orígenes existentes y añade a `CORS_ORIGINS` el origen HTTPS exacto de la PWA. Separa los valores por comas, sin espacios ni barra final. El Blueprint usa `sync: false` y ya no sobrescribe la lista.
4. Despliega el backend con la lista actualizada y prueba el ingreso, los documentos y los avisos desde el sitio estático. [Guía de la PWA](PWA_TRABAJADOR.md#despliegue-en-render-y-cors)

### Arranque con migraciones

El comando de Render es `npm run prisma:migrate:deploy && npm run start:prod`. Cada instancia comprueba las migraciones pendientes antes de abrir el puerto. Si falla Prisma, el proceso se detiene. Dos arranques simultáneos compiten por el bloqueo de migración de PostgreSQL; una instancia puede agotar la espera y necesitar otro arranque después de que termine la primera. Mantén el bloqueo habilitado y diseña las migraciones para que la versión anterior pueda seguir sirviendo durante la transición. [Bloqueo de Prisma Migrate](https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production#advisory-locking)

Una migración larga retrasa tanto la apertura del puerto como la respuesta de `/api/v1/health` y puede hacer que Render declare fallido el despliegue. Para cambios de gran volumen, planifica una ejecución controlada antes del despliegue o una etapa de predeploy si el plan la admite. Tras un fallo, revisa los logs de Prisma y el estado de las migraciones antes de reintentar. [Flujo de despliegue de Render](https://render.com/docs/deploys)

### 4. Verificar RLS después de migrar
```bash
psql "$DATABASE_URL" -X -1 -v ON_ERROR_STOP=1 \
  -c 'SET TRANSACTION READ ONLY' -f prisma/verificar-rls.sql
```

### 4.1 Cargar datos semilla (manual)
```bash
npm run prisma:seed
```

### 4.2 Checklist de base de datos
- [ ] Blueprint aplicado (instancia existe, vacía).
- [ ] `prisma migrate deploy` corrió en el primer deploy (tablas existen).
- [ ] Políticas RLS instaladas por las migraciones y verificadas.
- [ ] Seed corrido manualmente.
- [ ] Probar el endpoint de salud después de las migraciones.

### 5. Proteger la rama `main` en GitHub
GitHub → repo → **Settings → Branches → Add branch protection rule** → `main`:
- ✅ Require a pull request before merging
- ✅ Require status checks to pass before merging → seleccionar el job `ci`
  (solo aparece en la lista **después** de que el workflow haya corrido
  exitosamente al menos una vez sobre `main` — si nunca corrió, actívalo
  sin este checkbox primero, haz un PR de prueba, y luego vuelve a editar
  la regla para marcarlo)
- ✅ Require approvals (mínimo 1)

## Flujo de trabajo del día a día

1. `git checkout -b feature/nombre-corto`
2. Commitea tus cambios.
3. `git push origin feature/nombre-corto` → abre PR contra `main`.
4. GitHub Actions corre solo. Si falla, corrige y vuelve a pushear.
5. El otro revisa y aprueba.
6. Merge a `main` → Render redeploya automáticamente (~2-5 min).

## Verificar que el deploy salió bien
```
GET https://minera-backend.onrender.com/api/v1/health
→ { "status": "ok", "timestamp": "..." }
```

## Patrón de seguridad para futuros endpoints de lectura de documentos

Cuando se construya un endpoint que devuelva la URL firmada de un documento
ya subido (ej. para que RRHH o el propio trabajador lo visualicen), la regla
dura es: **el `fileKey` nunca se acepta como parámetro del cliente.** Siempre
se resuelve consultando la tabla `documento` por su ID interno y verificando
explícitamente que pertenece al trabajador autorizado (o que el actor tiene
un rol con permiso amplio, como RRHH/GERENCIA). Solo después de esa
verificación se llama a `storageService.obtenerUrlFirmadaLectura(...)`.

## Troubleshooting — problemas reales ya resueltos

### CI se queda "Queued" (amarillo/gris) indefinidamente, sin iniciar steps
Causa más probable: desajuste entre dónde vive realmente el código en el
repo y las rutas asumidas por `render.yaml`/`ci.yml`. En una versión anterior
de este proyecto, el código vivía en una subcarpeta (`minera-backend/`) y
`ci.yml` tenía `defaults.run.working-directory: minera-backend` — al mover
todo a la raíz del repo sin actualizar esa configuración (o viceversa), el
workflow podía quedar mal referenciado. Solución: confirmar que la ubicación
real del `package.json` en el repo coincide exactamente con lo que asumen
`render.yaml` (sin `rootDir` si está en la raíz) y `ci.yml` (sin
`working-directory` si está en la raíz).

Otras causas a descartar en orden: cuota de minutos de Actions agotada
(Settings de la cuenta → Billing → Actions), permisos de Actions
restringidos (repo → Settings → Actions → General), o el workflow
individual deshabilitado manualmente (Actions → nombre del workflow →
buscar banner "This workflow is disabled").

### `ENOENT: no such file or directory, open '.../package.json'` en Render
Causa: Render buscando el `package.json` en una ruta que no coincide con
la estructura real del repo. Solución: si el código está en la raíz, no usar
`rootDir` en `render.yaml`. Si está en una subcarpeta, sí usarlo.

### Build falla buscando `nest`/`@nestjs/cli`
Causa: Render corre `npm install` con `NODE_ENV=production`, que omite
`devDependencies`, y `@nestjs/cli` estaba ahí. Solución aplicada: usar
`npm install --include=dev` en el build command (ya en `render.yaml`), y
mantener `@nestjs/cli` en `dependencies` como doble seguro.

### `dist/main.js` no existe pese a que el build dice "0 errors"
Causa: caché incremental de TypeScript (`*.tsbuildinfo`) corrupta.
Solución aplicada: se quitó `"incremental": true` de `tsconfig.json`
permanentemente, y `*.tsbuildinfo` está en `.gitignore`.
