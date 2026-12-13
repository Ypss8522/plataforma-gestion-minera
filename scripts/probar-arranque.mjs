// Desde la raíz, después del build, con PostgreSQL migrado y Redis de prueba.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const ejemplo = parseEnv(await readFile('.env.example', 'utf8'));
const entrada = resolve('dist/main.js');
const directorio = await mkdtemp(join(tmpdir(), 'minera-arranque-'));
const ajustes = {
  DATABASE_URL: process.env.DATABASE_URL,
  DIRECT_URL: process.env.DIRECT_URL,
  REDIS_HOST: process.env.REDIS_HOST,
  REDIS_PORT: process.env.REDIS_PORT,
  PORT: process.env.PORT || '39123',
  JWT_SECRET: randomUUID(),
  NOTIFICACIONES_CRON_SECRET: randomUUID(),
  STORAGE_ACCESS_KEY_ID: 'prueba-local',
  STORAGE_SECRET_ACCESS_KEY: randomUUID(),
};
async function probar(modo) {
  const valores = { ...ajustes, NODE_ENV: modo,
    RESEND_API_KEY: modo === 'production' ? 'solo-prueba' : '',
    RESEND_FROM: modo === 'production' ? 'prueba@example.invalid' : '',
  };
  // Una variable ausente del ejemplo nunca pasa al hijo, aunque exista en el runner.
  const env = Object.fromEntries(Object.entries(ejemplo).map(([k, v]) => [k, valores[k] ?? v]));
  assert.equal(env.NODE_ENV, modo);
  const hijo = spawn(process.execPath, [entrada], { cwd: directorio, env, stdio: 'inherit' });
  const fin = once(hijo, 'exit');
  try {
    const limite = Date.now() + 30_000;
    while (Date.now() < limite) {
      if (hijo.exitCode !== null || hijo.signalCode) throw new Error('La API terminó antes del health en ' + modo);
      const respuesta = await fetch('http://127.0.0.1:' + env.PORT + '/api/v1/health',
        { signal: AbortSignal.timeout(1000) }).catch(() => null);
      if (respuesta) {
        assert.equal(respuesta.status, 200);
        assert.equal((await respuesta.json()).status, 'ok');
        const readiness = await fetch('http://127.0.0.1:' + env.PORT + '/api/v1/health/ready',
          { signal: AbortSignal.timeout(4000) });
        assert.equal(readiness.status, 200);
        assert.deepEqual(await readiness.json(), { status: 'ok' });
        console.log(modo + ' · health y readiness → 200');
        return;
      }
      await esperar(250);
    }
    throw new Error('La API no abrió el puerto a tiempo en ' + modo);
  } finally {
    hijo.kill();
    await fin;
  }
}
try {
  await probar('development');
  await probar('production');
} finally {
  await rm(directorio, { recursive: true, force: true });
}
