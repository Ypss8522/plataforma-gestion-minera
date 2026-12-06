import { Prisma } from '@prisma/client';

export function vigenciaMatrizEn(fecha: Date): Prisma.MatrizRequisitoWhereInput {
  return {
    vigenteDesde: { lte: fecha },
    OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }],
  };
}

export function seleccionarVersionVigente<T extends { version: number }>(requisitosActivos: T[]) {
  const version = requisitosActivos.length
    ? Math.max(...requisitosActivos.map(requisito => requisito.version))
    : 1;
  return { version, requisitos: requisitosActivos.filter(requisito => requisito.version === version) };
}
