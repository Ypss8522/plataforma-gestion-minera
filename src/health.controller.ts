import { InjectQueue } from '@nestjs/bull';
import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import type { Queue } from 'bull';
import { QUEUE_RECALCULO_ESTADO } from './acreditacion/constants/recalculo.constants';
import { Public } from './common/decorators/public.decorator';
import { PrismaService } from './prisma/prisma.service';

@Controller('api/v1/health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUE_RECALCULO_ESTADO) private readonly recalculo: Queue,
  ) {}

  @Public()
  @Get()
  check() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async readiness() {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      if (this.recalculo.client.status !== 'ready') throw new Error('Redis no está listo');
      const limite = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Tiempo de espera agotado')), 2_000);
      });
      await Promise.race([
        Promise.all([this.prisma.$queryRaw`SELECT 1`, this.recalculo.client.ping()]),
        limite,
      ]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable' });
    } finally {
      clearTimeout(timeout);
    }
  }
}
