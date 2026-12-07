import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, ForbiddenException, Headers, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { NotificacionesConfig } from '../notificaciones/notificaciones.config';
import { RecalculoScheduler } from './schedulers/recalculo.scheduler';

@Controller('api/v1/interno/notificaciones')
export class NotificacionesInternasController {
  constructor(private readonly config: NotificacionesConfig, private readonly scheduler: RecalculoScheduler) {}

  @Public()
  @Post('ejecutar')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(202)
  ejecutar(@Headers('x-notificaciones-secret') recibido?: string) {
    const hash = (valor: string) => createHash('sha256').update(valor).digest();
    if (!timingSafeEqual(hash(recibido ?? ''), hash(this.config.cronSecret))) {
      throw new ForbiddenException('Disparador no autorizado.');
    }
    return this.scheduler.encolarRecalculoDiario();
  }
}
