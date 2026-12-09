import { Injectable } from '@nestjs/common';
import { Documento, Prisma } from '@prisma/client';
import { recalcularSemaforoDocumento } from '../acreditacion/utils/recalculo.util';
import { NotificacionesConfig } from './notificaciones.config';

@Injectable()
export class AvisosVencimientoService {
  constructor(private readonly config: NotificacionesConfig) {}

  async registrar(
    tx: Prisma.TransactionClient,
    documento: Pick<Documento, 'id' | 'trabajadorId' | 'documentoTipoId' | 'estadoSemaforo' | 'fechaVencimiento' | 'createdAt'>,
    tipo: { id: string; nombre: string; ventanaAlertaDias: number; requiereVencimiento: boolean },
    fecha: Date,
  ) {
    const { estadoSemaforo: estado, createdAt } = documento;
    if (fecha < this.config.activaDesde || (estado !== 'AMARILLO' && estado !== 'ROJO')) return;

    if (createdAt < this.config.activaDesde) {
      const antes = new Date(this.config.activaDesde.getTime() - 1);
      const historico = recalcularSemaforoDocumento({ ...documento, documentoTipo: tipo }, antes).estado;
      if (historico === estado || historico === 'ROJO') return;
    }

    await tx.notificacionVencimiento.createMany({
      data: {
        documentoId: documento.id, trabajadorId: documento.trabajadorId, estado,
        documentoTipo: tipo.nombre, fechaVencimiento: documento.fechaVencimiento, creadaEn: fecha,
      },
      skipDuplicates: true,
    });
  }
}
