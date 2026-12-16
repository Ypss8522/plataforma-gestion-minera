import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ROL_SISTEMA_NOTIFICACIONES } from '../prisma/prisma.service';

export const CONTEXTO_NOTIFICACIONES = { rol: ROL_SISTEMA_NOTIFICACIONES };
export const ZONA_LIMA = 'America/Lima';

@Injectable()
export class NotificacionesConfig {
  readonly activaDesde: Date;
  readonly cronSecret: string;
  readonly resendApiKey: string;
  readonly remitente: string;
  readonly envioHabilitado: boolean;

  constructor(config: ConfigService) {
    this.activaDesde = new Date(config.getOrThrow<string>('NOTIFICACIONES_ACTIVAS_DESDE').trim());
    this.cronSecret = config.getOrThrow<string>('NOTIFICACIONES_CRON_SECRET').trim();
    this.resendApiKey = config.get<string>('RESEND_API_KEY')?.trim() ?? '';
    this.remitente = config.get<string>('RESEND_FROM')?.trim() ?? '';
    this.envioHabilitado = Boolean(this.resendApiKey && this.remitente);
    if (!this.envioHabilitado) {
      new Logger(NotificacionesConfig.name).warn('Envío de correo deshabilitado. Los lotes quedan pendientes.');
    }
  }
}
