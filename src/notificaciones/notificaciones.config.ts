import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const CONTEXTO_NOTIFICACIONES = { rol: 'SISTEMA_NOTIFICACIONES' };
export const ZONA_LIMA = 'America/Lima';

@Injectable()
export class NotificacionesConfig {
  readonly activaDesde: Date;
  readonly cronSecret: string;
  readonly resendApiKey: string;
  readonly remitente: string;

  constructor(private readonly config: ConfigService) {
    const inicio = this.requireEnv('NOTIFICACIONES_ACTIVAS_DESDE');
    this.activaDesde = new Date(inicio);
    if (!/(Z|[+-]\d{2}:\d{2})$/.test(inicio) || !Number.isFinite(this.activaDesde.getTime())) {
      throw new Error('NOTIFICACIONES_ACTIVAS_DESDE debe indicar un instante ISO 8601 con zona.');
    }
    this.cronSecret = this.requireEnv('NOTIFICACIONES_CRON_SECRET');
    if (this.cronSecret.length < 32) throw new Error('NOTIFICACIONES_CRON_SECRET requiere al menos 32 caracteres.');
    this.resendApiKey = this.requireEnv('RESEND_API_KEY');
    this.remitente = this.requireEnv('RESEND_FROM');
  }

  private requireEnv(clave: string): string {
    const valor = this.config.get<string>(clave)?.trim();
    if (!valor) throw new Error(`Falta la variable de entorno ${clave}.`);
    return valor;
  }
}
