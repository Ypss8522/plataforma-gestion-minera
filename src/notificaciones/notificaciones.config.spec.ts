import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validarEntorno } from '../common/validar-entorno';
import { PrismaService } from '../prisma/prisma.service';
import { CorreosNotificacionesService } from './correos-notificaciones.service';
import { NotificacionesConfig } from './notificaciones.config';

const base = {
  DATABASE_URL: 'local', DIRECT_URL: 'local', JWT_SECRET: 'local',
  STORAGE_ENDPOINT: 'local', STORAGE_BUCKET: 'local', STORAGE_ACCESS_KEY_ID: 'local', STORAGE_SECRET_ACCESS_KEY: 'local',
  NOTIFICACIONES_ACTIVAS_DESDE: '2026-12-10T00:00:00-05:00', NOTIFICACIONES_CRON_SECRET: 'x'.repeat(32),
};

describe('Configuración de arranque', () => {
  it('incluye todas las variables faltantes en el mismo error de producción', () => {
    expect(() => validarEntorno({ NODE_ENV: 'production' })).toThrow(
      'Faltan ' + Object.keys(base).join(', ') + ', RESEND_API_KEY, RESEND_FROM',
    );
  });

  it('indica también errores de fecha y longitud sin exponer valores', () => {
    expect(() => validarEntorno({ ...base, NODE_ENV: 'production',
      NOTIFICACIONES_ACTIVAS_DESDE: 'ayer', NOTIFICACIONES_CRON_SECRET: 'abc' }))
      .toThrow(/Faltan RESEND_API_KEY, RESEND_FROM.*ISO 8601.*32 caracteres/);
  });

  it.each([['', ''], ['clave', ' '], ['', 'rrhh@example.invalid']])(
    'pausa preparación y entrega cuando Resend está incompleto fuera de producción',
    async (key, from) => {
      const env = validarEntorno({ ...base, NODE_ENV: 'development', RESEND_API_KEY: key, RESEND_FROM: from });
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
      const prisma = { withRlsContext: jest.fn() };
      try {
        const config = new NotificacionesConfig({ get: (k: string) => env[k],
          getOrThrow: (k: string) => env[k] } as ConfigService);
        const correos = new CorreosNotificacionesService(prisma as unknown as PrismaService, config);
        await correos.recuperarPendientes();
        await correos.consumirPendientes();
        await correos.consumirPendientes();
        expect(prisma.withRlsContext).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledTimes(1);
      } finally { warn.mockRestore(); }
    },
  );
});
