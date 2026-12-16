import { BadRequestException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  entradaAuditoriaAcceso, generarCodigoAcceso, hashCodigo, prepararCuentaTrabajador, usuarioParaIngreso,
} from './acceso-trabajador';

@Injectable()
export class CuentasTrabajadoresService {
  constructor(private readonly prisma: PrismaService) {}

  async emitir(trabajadorId: string, actor: JwtPayload, solicitud: { correoAcceso: string } | 'recuperar') {
    const accion = solicitud === 'recuperar' ? 'RECUPERAR_ACCESO' : 'CREAR_ACCESO';
    try {
      return await this.prisma.withRlsContext(actor, async (tx) => {
        const [trabajador] = await tx.$queryRaw<{ id: string; empresa_id: string }[]>`
          SELECT id, empresa_id FROM trabajador
          WHERE id = ${trabajadorId} AND estado_general <> 'INACTIVO'
          FOR UPDATE
        `;
        if (!trabajador) throw new NotFoundException('El acceso no está disponible para este expediente.');

        if (solicitud === 'recuperar') {
          const existente = await tx.usuario.findUnique({
            where: { trabajadorId, rol: 'TRABAJADOR', activo: true },
            select: { id: true, email: true },
          });
          if (!existente) throw new NotFoundException('El acceso no está disponible para este expediente.');
          const acceso = generarCodigoAcceso();
          const { count } = await tx.usuario.updateMany({ where: { id: existente.id, activo: true }, data: acceso.campos });
          if (!count) throw new NotFoundException('El acceso no está disponible para este expediente.');
          await tx.auditoriaLog.create({ data: entradaAuditoriaAcceso(accion, actor.usuarioId, existente.id) });
          return { usuario: usuarioParaIngreso(existente.email), codigo: acceso.codigo, vence: acceso.vence };
        }

        const { datos, entrega } = prepararCuentaTrabajador(trabajador.id, trabajador.empresa_id, solicitud.correoAcceso);
        const [cuenta] = await tx.usuario.createManyAndReturn({ data: datos, skipDuplicates: true, select: { id: true } });
        if (!cuenta) throw new NotFoundException('El acceso no está disponible para este expediente.');
        await tx.auditoriaLog.create({ data: entradaAuditoriaAcceso(accion, actor.usuarioId, cuenta.id) });
        return entrega;
      });
    } catch (error) {
      if (error instanceof HttpException) {
        await this.prisma.auditoriaLog.create({ data: entradaAuditoriaAcceso(accion + '_RECHAZADO', actor.usuarioId) });
      }
      throw error;
    }
  }

  async cambiarConCodigo(codigo: string, password: string) {
    const accesoHash = hashCodigo(codigo.trim());
    const where = { accesoHash, activo: true, rol: 'TRABAJADOR' } satisfies Prisma.UsuarioWhereInput;
    const cuenta = await this.prisma.usuario.findUnique({ where, select: { id: true, accesoVence: true } });
    if (cuenta?.accesoVence && cuenta.accesoVence > new Date()
      && password.length >= 10 && Buffer.byteLength(password) <= 72) {
      const passwordHash = await bcrypt.hash(password, 12);
      const aplicada = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.usuario.updateMany({
          where: { ...where, id: cuenta.id, accesoVence: { gt: new Date() } },
          data: { passwordHash, accesoHash: null, accesoVence: null },
        });
        if (count === 0) return false;
        await tx.auditoriaLog.create({ data: entradaAuditoriaAcceso('CLAVE_ESTABLECIDA', cuenta.id, cuenta.id) });
        return true;
      });
      if (aplicada) return;
    }
    await this.prisma.auditoriaLog.create({ data: entradaAuditoriaAcceso('CODIGO_RECHAZADO') });
    throw new BadRequestException('Revisa el código y usa una contraseña de 10 caracteres o más. Si el código venció, pide otro a RR. HH.');
  }
}
