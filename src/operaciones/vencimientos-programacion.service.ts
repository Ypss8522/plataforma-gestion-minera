import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PRIORIDAD_EVIDENCIA } from '../acreditacion/utils/evidencia-documental.util';
import { seleccionarVersionVigente, vigenciaMatrizEn } from '../acreditacion/utils/matriz-vigente.util';

const MILISEGUNDOS_POR_DIA = 86_400_000;

type TipoRequerido = { documentoTipoId: string; documentoTipo: string };
type AlertaVencimiento = TipoRequerido & { estado: 'ROJO' | 'AMARILLO'; fechaVencimiento: Date; diasDiferencia: number };
type Evidencia = { estado: AlertaVencimiento['estado'] | 'VERDE'; fechaVencimiento: Date; diasDiferencia: number };

function diaUtc(fecha: Date): number {
  return Date.parse(fecha.toISOString().slice(0, 10));
}

@Injectable()
export class VencimientosProgramacionService {
  async evaluar(
    tx: Prisma.TransactionClient,
    { trabajadorId, mineraId, fechaInicio, fechaFin, exigirRequisitos = false }: {
      trabajadorId: string; mineraId: string; fechaInicio: Date; fechaFin: Date | null; exigirRequisitos?: boolean;
    },
  ) {
    const inicio = diaUtc(fechaInicio);
    const fin = diaUtc(fechaFin ?? fechaInicio);
    if (fin < inicio) {
      throw new ConflictException({
        error: { code: 'FECHA_FIN_INVALIDA', message: 'La fecha de fin no puede ser anterior a la fecha de inicio.' },
      });
    }
    const trabajador = await tx.trabajador.findUnique({
      where: { id: trabajadorId },
      select: {
        tags: { select: { tag: { select: { nombre: true } } } },
        estadosContexto: { where: { mineraId }, select: { cargoId: true } },
      },
    });
    if (!trabajador) {
      throw new NotFoundException({
        error: { code: 'TRABAJADOR_NO_ENCONTRADO', message: 'El trabajador especificado no existe.' },
      });
    }

    const cargosIds = new Set(trabajador.estadosContexto.map(({ cargoId }) => cargoId));
    if (trabajador.tags.length) {
      const tags = new Set(trabajador.tags.map(({ tag }) => tag.nombre.trim().toLowerCase()));
      const cargos = await tx.cargo.findMany({ select: { id: true, nombre: true } });
      for (const cargo of cargos) {
        if (tags.has(cargo.nombre.trim().toLowerCase())) cargosIds.add(cargo.id);
      }
    }

    const documentosBloqueantes: AlertaVencimiento[] = [];
    const documentosFaltantes: TipoRequerido[] = [];
    if (cargosIds.size === 0) {
      return { codigo: 'CARGO_NO_DETERMINADO' as const, requiereOverride: true, documentosBloqueantes, documentosFaltantes };
    }

    const requisitos = await tx.matrizRequisito.findMany({
      where: { mineraId, ...vigenciaMatrizEn(fechaInicio), cargoId: { in: [...cargosIds] } },
      select: {
        cargoId: true, version: true, obligatorio: true, documentoTipoId: true,
        documentoTipo: { select: { nombre: true, requiereVencimiento: true } },
      },
      orderBy: [{ cargoId: 'asc' }, { documentoTipoId: 'asc' }],
    });
    const requisitosPorCargo = new Map<string, typeof requisitos>();
    for (const requisito of requisitos) {
      const grupo = requisitosPorCargo.get(requisito.cargoId) ?? [];
      grupo.push(requisito);
      requisitosPorCargo.set(requisito.cargoId, grupo);
    }
    const tipos = new Map([...requisitosPorCargo.values()].flatMap(grupo => seleccionarVersionVigente(grupo).requisitos
      .filter(requisito => requisito.obligatorio).map(requisito => [requisito.documentoTipoId, requisito.documentoTipo] as const)));

    if (tipos.size === 0 && exigirRequisitos) {
      return { codigo: 'MATRIZ_SIN_REQUISITOS' as const, requiereOverride: true, documentosBloqueantes, documentosFaltantes };
    }
    if (tipos.size === 0) return { requiereOverride: false, documentosBloqueantes, documentosFaltantes };
    const documentos = await tx.documento.findMany({
      where: { trabajadorId, documentoTipoId: { in: [...tipos.keys()] }, reemplazadoPor: null },
      select: { documentoTipoId: true, fechaEmision: true, fechaVencimiento: true },
    });
    const tiposPresentes = new Set<string>();
    const evidenciaPorTipo = new Map<string, Evidencia>();
    for (const documento of documentos) {
      if (documento.fechaEmision && diaUtc(documento.fechaEmision) > inicio) continue;
      tiposPresentes.add(documento.documentoTipoId);
      if (!documento.fechaVencimiento) continue;
      const vencimiento = diaUtc(documento.fechaVencimiento);
      const diasDiferencia = (vencimiento - inicio) / MILISEGUNDOS_POR_DIA;
      const estado = vencimiento < inicio ? 'ROJO' : vencimiento <= fin ? 'AMARILLO' : 'VERDE';
      const previa = evidenciaPorTipo.get(documento.documentoTipoId);
      if (!previa || PRIORIDAD_EVIDENCIA[estado] > PRIORIDAD_EVIDENCIA[previa.estado] ||
          (estado === previa.estado && diasDiferencia > previa.diasDiferencia)) {
        evidenciaPorTipo.set(documento.documentoTipoId, { estado, fechaVencimiento: documento.fechaVencimiento, diasDiferencia });
      }
    }

    for (const [documentoTipoId, tipo] of tipos) {
      const requerido = { documentoTipoId, documentoTipo: tipo.nombre };
      const evidencia = evidenciaPorTipo.get(documentoTipoId);
      if (!tiposPresentes.has(documentoTipoId) || (tipo.requiereVencimiento && !evidencia)) {
        documentosFaltantes.push(requerido);
      } else if (tipo.requiereVencimiento && evidencia && evidencia.estado !== 'VERDE') {
        documentosBloqueantes.push({ ...requerido, ...evidencia, estado: evidencia.estado });
      }
    }
    return { requiereOverride: documentosBloqueantes.length > 0 || documentosFaltantes.length > 0, documentosBloqueantes, documentosFaltantes };
  }
}
