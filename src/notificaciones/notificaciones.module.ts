import { Module } from '@nestjs/common';
import { AvisosVencimientoService } from './avisos-vencimiento.service';
import { CorreosNotificacionesService } from './correos-notificaciones.service';
import { NotificacionesConfig } from './notificaciones.config';

@Module({
  providers: [NotificacionesConfig, AvisosVencimientoService, CorreosNotificacionesService],
  exports: [NotificacionesConfig, AvisosVencimientoService, CorreosNotificacionesService],
})
export class NotificacionesModule {}
