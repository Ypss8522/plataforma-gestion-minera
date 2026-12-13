import { ServiceUnavailableException } from '@nestjs/common';
import type { Queue } from 'bull';
import { HealthController } from './health.controller';
import { PrismaService } from './prisma/prisma.service';

describe('Disponibilidad de la API', () => {
  const preparar = () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const client = { status: 'ready', ping: jest.fn().mockResolvedValue('PONG') };
    const controller = new HealthController(prisma as unknown as PrismaService, { client } as unknown as Queue);
    return { controller, prisma, client };
  };

  it('comprueba PostgreSQL y Redis', async () => {
    const { controller, prisma, client } = preparar();
    await expect(controller.readiness()).resolves.toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(client.ping).toHaveBeenCalledTimes(1);
  });

  it('devuelve 503 sin detalles de PostgreSQL', async () => {
    const { controller, prisma } = preparar();
    prisma.$queryRaw.mockRejectedValue(new Error('detalle interno de la base'));
    await expect(controller.readiness()).rejects.toMatchObject({
      status: 503, response: { status: 'unavailable' },
    });
  });

  it('no envía un ping si Redis está reconectando', async () => {
    const { controller, client } = preparar();
    client.status = 'reconnecting';
    await expect(controller.readiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(client.ping).not.toHaveBeenCalled();
  });

  it('responde cuando una dependencia supera el límite de espera', async () => {
    jest.useFakeTimers();
    try {
      const { controller, client } = preparar();
      client.ping.mockReturnValue(new Promise(() => undefined));
      const resultado = expect(controller.readiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
      await jest.advanceTimersByTimeAsync(2_000);
      await resultado;
    } finally {
      jest.useRealTimers();
    }
  });
});
