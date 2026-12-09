import { Prisma } from '@prisma/client';
import { PaginaNotificacionesDto } from './pagina-notificaciones.dto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MobileService {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerMiEstado(trabajadorId: string) {
    return this.prisma.withRlsContext({ rol: 'TRABAJADOR', trabajadorId }, async (tx) => {
      const trabajador = await tx.trabajador.findUnique({
        where: { id: trabajadorId },
        select: { id: true, nombres: true, apellidos: true, dni: true, estadoGeneral: true },
      });

      if (!trabajador) {
        throw new NotFoundException({
          error: { code: 'TRABAJADOR_NO_ENCONTRADO', message: 'No se encontró el trabajador.' },
        });
      }

      const contextos = await tx.trabajadorEstadoContexto.findMany({
        where: { trabajadorId },
        include: { minera: true, cargo: true },
      });

      const documentos = await tx.documento.findMany({
        where: { trabajadorId },
        include: { documentoTipo: true },
        orderBy: { fechaVencimiento: 'asc' },
      });

      return {
        trabajador,
        contextos: contextos.map((c: any) => ({
          minera: { id: c.minera.id, nombre: c.minera.nombre, colorPrimario: c.minera.colorPrimario },
          cargo: { id: c.cargo.id, nombre: c.cargo.nombre },
          porcentajeAvance: c.porcentajeAvance,
          es100Porciento: c.es100Porciento,
        })),
        documentos: documentos.map((d: any) => ({
          documentoTipo: d.documentoTipo.nombre,
          estadoSemaforo: d.estadoSemaforo,
          fechaVencimiento: d.fechaVencimiento,
        })),
      };
    });
  }

  obtenerMisNotificaciones(trabajadorId: string, { page, limit }: PaginaNotificacionesDto) {
    return this.prisma.withRlsContext({ rol: 'TRABAJADOR', trabajadorId }, async (tx: Prisma.TransactionClient) => {
      const where = { trabajadorId };
      const notificaciones = await tx.notificacionVencimiento.findMany({
        where,
        select: { id: true, documentoId: true, documentoTipo: true, estado: true,
          fechaVencimiento: true, creadaEn: true, leidaEn: true },
        orderBy: [{ creadaEn: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const total = await tx.notificacionVencimiento.count({ where });
      return { trabajadorId, notificaciones, page, limit, total };
    });
  }

  async marcarNotificacionLeida(trabajadorId: string, id: string) {
    await this.prisma.withRlsContext({ rol: 'TRABAJADOR', trabajadorId }, async (tx: Prisma.TransactionClient) => {
      const where = { id, trabajadorId };
      const { count } = await tx.notificacionVencimiento.updateMany({
        where: { ...where, leidaEn: null },
        data: { leidaEn: new Date() },
      });
      if (!count && !await tx.notificacionVencimiento.count({ where })) {
        throw new NotFoundException('Notificación no encontrada.');
      }
    });
  }
}
