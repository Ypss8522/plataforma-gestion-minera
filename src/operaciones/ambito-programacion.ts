import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, RolUsuario } from '@prisma/client';
import { JwtPayload } from '../common/decorators/current-user.decorator';

export async function resolverEmpresaProgramacion(
  tx: Prisma.TransactionClient, actor: JwtPayload, mineraId: string, solicitada?: string,
) {
  const global = actor.rol === RolUsuario.SUPER_ADMIN;
  if (!global && (!actor.empresaId || (solicitada && solicitada !== actor.empresaId))) {
    throw new ForbiddenException('Solo puedes programar para la empresa asociada a tu sesión.');
  }

  const empresaId = global ? solicitada ?? actor.empresaId ?? undefined : actor.empresaId!;
  const relaciones = await tx.empresaMinera.findMany({
    where: { mineraId, activo: true, empresaId },
    select: { empresaId: true },
    take: 2,
  });
  if (!relaciones.length) throw new ForbiddenException('La empresa no atiende esta minera.');
  if (relaciones.length > 1) throw new BadRequestException('Especifica la empresa que atenderá la programación.');
  return relaciones[0].empresaId;
}

export async function validarMiembroDeEmpresa(
  tx: Prisma.TransactionClient, trabajadorId: string, empresaId: string | null, mineraId: string,
) {
  if (!empresaId) throw new ForbiddenException('La programación requiere una empresa titular antes de asignar personal.');
  const trabajador = await tx.trabajador.findUnique({ where: { id: trabajadorId, empresaId }, select: { id: true } });
  if (!trabajador) throw new NotFoundException('El trabajador no está disponible para esta empresa.');
  await verificarMineraActiva(tx, empresaId, mineraId);
}

export async function verificarMineraActiva(tx: Prisma.TransactionClient, empresaId: string, mineraId: string) {
  const relacion = await tx.empresaMinera.findUnique({ where: { empresaId_mineraId: { empresaId, mineraId } }, select: { activo: true } });
  if (!relacion?.activo) throw new ForbiddenException('La empresa no atiende esta minera.');
}
