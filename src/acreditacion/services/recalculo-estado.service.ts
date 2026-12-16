import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AvisosVencimientoService } from '../../notificaciones/avisos-vencimiento.service';
import { CONTEXTO_NOTIFICACIONES } from '../../notificaciones/notificaciones.config';
import { PrismaService } from '../../prisma/prisma.service';
import { calcularAvanceContexto, recalcularSemaforoDocumento } from '../utils/recalculo.util';

@Injectable()
export class RecalculoEstadoService {
  private readonly logger = new Logger(RecalculoEstadoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosVencimientoService,
  ) {}

  async recalcularTrabajador(trabajadorId: string, fechaReferencia: Date = new Date()) {
    return this.prisma.withRlsContext(CONTEXTO_NOTIFICACIONES, async (tx: Prisma.TransactionClient) => {
      // Los workers diario, individual y de cambios de matriz comparten el mismo bloqueo por trabajador.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext('recalculo-acreditacion'), hashtext(${trabajadorId}))
      `;
      return this.recalcularEnTransaccion(tx, trabajadorId, fechaReferencia);
    }, { timeout: 30_000 });
  }

  private async recalcularEnTransaccion(tx: Prisma.TransactionClient, trabajadorId: string, fechaReferencia: Date) {
    const trabajador = await tx.trabajador.findUnique({
      where: { id: trabajadorId },
      include: {
        documentos: { where: { reemplazadoPor: null }, include: { documentoTipo: true } },
        estadosContexto: true,
        tags: { include: { tag: true } },
        empresa: {
          include: {
            mineras: { where: { activo: true } },
          },
        },
      },
    });

    if (!trabajador) {
      this.logger.warn('El trabajador solicitado ya no existe.');
      return null;
    }

    let documentosActualizados = 0;
    for (const documento of trabajador.documentos) {
      const { estado } = recalcularSemaforoDocumento(documento, fechaReferencia);
      const cambioEstado = estado !== documento.estadoSemaforo;
      if (!cambioEstado && documento.estadoActualizadoEn !== null) continue;
      await tx.documento.update({
        where: { id: documento.id },
        data: { estadoActualizadoEn: fechaReferencia, ...(cambioEstado && { estadoSemaforo: estado }) },
      });
      if (!cambioEstado) continue;
      documento.estadoSemaforo = estado;
      await this.avisos.registrar(tx, documento, documento.documentoTipo, fechaReferencia);
      documentosActualizados++;
    }

    // 1. Identificar pares únicos (mineraId, cargoId) aplicables al trabajador
    const contextosMap = new Map<string, { mineraId: string; cargoId: string }>();

    // A. Contextos que ya existen para el trabajador
    for (const ctx of trabajador.estadosContexto) {
      const key = `${ctx.mineraId}:${ctx.cargoId}`;
      contextosMap.set(key, { mineraId: ctx.mineraId, cargoId: ctx.cargoId });
    }

    // B. Contextos derivados de los tags del trabajador que coinciden con cargos, para las mineras de su empresa
    const tagNombres = trabajador.tags.map((t) => t.tag.nombre.trim().toLowerCase());
    const cargos = await tx.cargo.findMany();
    const cargosCoincidentes = cargos.filter((c) => tagNombres.includes(c.nombre.trim().toLowerCase()));

    for (const em of trabajador.empresa.mineras) {
      for (const cargo of cargosCoincidentes) {
        const key = `${em.mineraId}:${cargo.id}`;
        if (!contextosMap.has(key)) {
          contextosMap.set(key, { mineraId: em.mineraId, cargoId: cargo.id });
        }
      }
    }

    // C. Si no tuviera contextos previos ni tags coincidentes, pero hay matrices configuradas para las mineras de su empresa
    if (contextosMap.size === 0) {
      for (const em of trabajador.empresa.mineras) {
        const matrices = await tx.matrizRequisito.findMany({
          where: { mineraId: em.mineraId },
          select: { cargoId: true },
          distinct: ['cargoId'],
        });
        for (const m of matrices) {
          const key = `${em.mineraId}:${m.cargoId}`;
          contextosMap.set(key, { mineraId: em.mineraId, cargoId: m.cargoId });
        }
      }
    }

    const resultadosContextos = [];

    // 2. Para cada contexto, obtener matriz vigente (última versión activa) y calcular avance
    for (const { mineraId, cargoId } of contextosMap.values()) {
      const requisitosActivos = await tx.matrizRequisito.findMany({
        where: {
          mineraId,
          cargoId,
          vigenteDesde: { lte: fechaReferencia },
          OR: [
            { vigenteHasta: null },
            { vigenteHasta: { gte: fechaReferencia } },
          ],
        },
        include: { documentoTipo: true },
        orderBy: { version: 'desc' },
      });

      const versionVigente = requisitosActivos.length > 0
        ? Math.max(...requisitosActivos.map((r) => r.version ?? 1))
        : 1;
      const requisitos = requisitosActivos.filter((r) => (r.version ?? 1) === versionVigente);

      const rawContexto = trabajador.estadosContexto.find(
        (c) => c.mineraId === mineraId && c.cargoId === cargoId,
      );

      const contextoActual = rawContexto
        ? {
            porcentajeAvance: Number(rawContexto.porcentajeAvance),
            es100Porciento: rawContexto.es100Porciento,
            fechaAlcanzo100: rawContexto.fechaAlcanzo100,
          }
        : null;

      const resultado = calcularAvanceContexto({
        requisitos,
        documentos: trabajador.documentos,
        contextoActual,
        fechaReferencia,
      });

      const contextoGuardado = await tx.trabajadorEstadoContexto.upsert({
        where: {
          trabajadorId_mineraId_cargoId: {
            trabajadorId: trabajador.id,
            mineraId,
            cargoId,
          },
        },
        update: {
          porcentajeAvance: resultado.porcentajeAvance,
          es100Porciento: resultado.es100Porciento,
          fechaAlcanzo100: resultado.fechaAlcanzo100,
          calculadoEn: fechaReferencia,
        },
        create: {
          trabajadorId: trabajador.id,
          mineraId,
          cargoId,
          porcentajeAvance: resultado.porcentajeAvance,
          es100Porciento: resultado.es100Porciento,
          fechaAlcanzo100: resultado.fechaAlcanzo100,
          calculadoEn: fechaReferencia,
        },
      });

      resultadosContextos.push({
        mineraId,
        cargoId,
        porcentajeAvance: Number(contextoGuardado.porcentajeAvance),
        es100Porciento: contextoGuardado.es100Porciento,
        fechaAlcanzo100: contextoGuardado.fechaAlcanzo100,
        documentosFaltantes: resultado.documentosFaltantes,
      });
    }

    return {
      trabajadorId: trabajador.id,
      contextos: resultadosContextos,
      documentosActualizados,
    };
  }

  /**
   * Recorre todos los trabajadores del sistema para recalcular semáforos y estados de contexto (Job diario Bull).
   */
  async recalcularTodosLosTrabajadores(fechaReferencia: Date = new Date()) {
    const inicio = Date.now();
    this.logger.log('Iniciando recálculo global de trabajadores y documentos...');

    const trabajadores = await this.prisma.withRlsContext(CONTEXTO_NOTIFICACIONES, (tx: Prisma.TransactionClient) =>
      tx.trabajador.findMany({ select: { id: true } }));

    let docsActualizados = 0;
    let totalContextos = 0;
    let fallidos = 0;
    for (const trabajador of trabajadores) {
      try {
        const resultado = await this.recalcularTrabajador(trabajador.id, fechaReferencia);
        if (resultado) {
          docsActualizados += resultado.documentosActualizados;
          totalContextos += resultado.contextos.length;
        }
      } catch {
        fallidos++;
      }
    }

    if (fallidos) {
      const mensaje = `Recálculo diario falló para ${fallidos} de ${trabajadores.length} trabajadores.`;
      this.logger.error(mensaje);
      throw new Error(mensaje);
    }

    const duracionMs = Date.now() - inicio;
    this.logger.log(
      `Recálculo global completado en ${duracionMs}ms. Trabajadores: ${trabajadores.length}, Contextos: ${totalContextos}, Docs modificados: ${docsActualizados}.`,
    );

    return {
      exito: true,
      totalTrabajadores: trabajadores.length,
      documentosSemaforoActualizados: docsActualizados,
      contextosCalculados: totalContextos,
      fechaEjecucion: fechaReferencia,
      duracionMs,
    };
  }

  /**
   * Recalcula los estados de los trabajadores afectados por un cambio en la matriz de (mineraId, cargoId).
   */
  async recalcularPorMatriz(
    mineraId: string,
    cargoId: string,
    fechaReferencia: Date = new Date(),
  ): Promise<{ trabajadoresRecalculados: number }> {
    const [contextosExistentes, trabajadoresEnMinera] = await this.prisma.withRlsContext(
      CONTEXTO_NOTIFICACIONES,
      (tx: Prisma.TransactionClient) => Promise.all([
        tx.trabajadorEstadoContexto.findMany({ where: { mineraId, cargoId }, select: { trabajadorId: true } }),
        tx.trabajador.findMany({
          where: { estadoGeneral: 'ACTIVO', empresa: { mineras: { some: { mineraId, activo: true } } } },
          select: { id: true },
        }),
      ]),
    );

    const ids = new Set<string>();
    for (const c of contextosExistentes ?? []) {
      ids.add(c.trabajadorId);
    }
    for (const t of trabajadoresEnMinera ?? []) {
      ids.add(t.id);
    }

    let trabajadoresRecalculados = 0;
    for (const trabajadorId of ids) {
      const res = await this.recalcularTrabajador(trabajadorId, fechaReferencia);
      if (res) {
        trabajadoresRecalculados += 1;
      }
    }

    this.logger.log(
      `Recálculo por cambio de matriz (${mineraId}/${cargoId}): ${trabajadoresRecalculados} trabajadores recalculados.`,
    );

    return { trabajadoresRecalculados };
  }
}
