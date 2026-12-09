import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

@Injectable()
export class ConvoyesService {
  constructor(private readonly prisma: PrismaService, private readonly vencimientos: VencimientosProgramacionService) {}

  async crear(codigo: string, mineraId: string, actor: JwtPayload) {
    try {
      return await this.prisma.withRlsContext(actor, (tx: Prisma.TransactionClient) =>
        tx.convoy.create({ data: { codigo, mineraId } }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new ConflictException('El código de convoy ya existe.');
        if (error.code === 'P2003') throw new NotFoundException('Minera no encontrada.');
      }
      throw error;
    }
  }

  listar(actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, (tx: Prisma.TransactionClient) =>
      tx.convoy.findMany({ orderBy: { codigo: 'asc' } }));
  }

  miembros(id: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
      const convoy = await tx.convoy.findUnique({ where: { id }, select: {
        miembros: { orderBy: [{ asignadoEn: 'asc' }, { id: 'asc' }] },
      } });
      if (!convoy) throw new NotFoundException('Convoy no encontrado.');
      return convoy.miembros;
    });
  }

  agregar(convoyId: string, trabajadorId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
      // Serializa las altas del convoy porque el esquema carece de UNIQUE(convoy_id, trabajador_id).
      const [convoy] = await tx.$queryRaw<{ minera_id: string }[]>`
        SELECT minera_id FROM convoy WHERE id = ${convoyId} FOR UPDATE
      `;
      if (!convoy) throw new NotFoundException('Convoy no encontrado.');
      const existente = await tx.convoyMiembro.findFirst({ where: { convoyId, trabajadorId }, select: { id: true } });
      if (existente) throw new ConflictException('El trabajador ya pertenece al convoy.');

      const hoy = new Date();
      const limite = new Date(hoy);
      limite.setUTCDate(limite.getUTCDate() + 30);
      const resultado = await this.vencimientos.evaluar(tx, {
        trabajadorId, mineraId: convoy.minera_id, fechaInicio: hoy, fechaFin: limite, exigirRequisitos: true,
      });
      if (resultado.requiereOverride) {
        const documentosProblematicos = [
          ...resultado.documentosBloqueantes,
          ...resultado.documentosFaltantes.map(tipo => ({ ...tipo, estado: 'FALTANTE', fechaVencimiento: null })),
        ];
        throw new ConflictException({ error: {
          code: resultado.codigo ?? 'ESCOLTA_NO_HABILITADO',
          message: 'No se pudo acreditar el 100% verde para asignar al convoy.',
          detalle: { documentosProblematicos },
        } });
      }
      return tx.convoyMiembro.create({ data: { convoyId, trabajadorId } });
    });
  }

  quitar(convoyId: string, trabajadorId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
      const { count } = await tx.convoyMiembro.deleteMany({ where: { convoyId, trabajadorId } });
      if (!count) throw new NotFoundException('Miembro no encontrado en el convoy.');
    });
  }
}
