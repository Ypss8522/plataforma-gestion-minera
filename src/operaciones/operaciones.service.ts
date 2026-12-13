import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AgregarMiembroDto } from './dto/agregar-miembro.dto';
import { CrearFrenteTrabajoDto } from './dto/crear-frente-trabajo.dto';
import { ActualizarFrenteTrabajoDto } from './dto/actualizar-frente-trabajo.dto';
import { FiltrarFrentesDto } from './dto/filtrar-frentes.dto';
import { ActualizarMiembroDto } from './dto/actualizar-miembro.dto';
import { CrearRequerimientoFrenteDto } from './dto/crear-requerimiento-frente.dto';
import { ActualizarRequerimientoFrenteDto } from './dto/actualizar-requerimiento-frente.dto';
import {
  ReporteDeficitFrentesQueryDto,
  ReporteDeficitQueryDto,
} from './dto/reporte-deficit-query.dto';
import {
  calcularReporteDeficitFrente,
  calcularReporteDeficitFrentes,
} from './utils/deficit-frente.util';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { Prisma, RolEnFrente, RolUsuario } from '@prisma/client';
import { resolverEmpresaProgramacion, validarMiembroDeEmpresa, verificarMineraActiva } from './ambito-programacion';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

const ROLES_OVERRIDE: readonly string[] = [RolUsuario.OPERACIONES, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN];

@Injectable()
export class OperacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vencimientos: VencimientosProgramacionService,
  ) {}

  // ----------------------------------------------------
  // FRENTES DE TRABAJO (CRUD)
  // ----------------------------------------------------

  async crearFrenteTrabajo(dto: CrearFrenteTrabajoDto, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const minera = await tx.minera.findUnique({
        where: { id: dto.mineraId },
      });
      if (!minera) {
        throw new NotFoundException({
          error: { code: 'MINERA_NO_ENCONTRADA', message: 'La empresa minera especificada no existe.' },
        });
      }

      if (dto.fechaFin && new Date(dto.fechaFin) < new Date(dto.fechaInicio)) {
        throw new ConflictException({
          error: {
            code: 'FECHA_FIN_INVALIDA',
            message: 'La fecha de fin no puede ser anterior a la fecha de inicio.',
          },
        });
      }

      const empresaId = await resolverEmpresaProgramacion(tx, actor, dto.mineraId, dto.empresaId);
      return tx.frenteTrabajo.create({
        data: {
          empresaId,
          mineraId: dto.mineraId,
          nombre: dto.nombre,
          fechaInicio: new Date(dto.fechaInicio),
          fechaFin: dto.fechaFin ? new Date(dto.fechaFin) : null,
          estado: dto.estado ?? 'PLANIFICADO',
        },
        include: {
          minera: { select: { id: true, nombre: true } },
          _count: { select: { miembros: true } },
        },
      });
    });
  }

  async listarFrentesTrabajo(filtros: FiltrarFrentesDto | undefined, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const where: any = {};

      if (filtros?.mineraId) {
        where.mineraId = filtros.mineraId;
      }
      if (filtros?.estado) {
        where.estado = filtros.estado;
      }
      if (filtros?.desde || filtros?.hasta) {
        where.fechaInicio = {};
        if (filtros.desde) {
          where.fechaInicio.gte = new Date(filtros.desde);
        }
        if (filtros.hasta) {
          where.fechaInicio.lte = new Date(filtros.hasta);
        }
      }

      return tx.frenteTrabajo.findMany({
        where,
        orderBy: { fechaInicio: 'desc' },
        include: {
          minera: { select: { id: true, nombre: true } },
          _count: { select: { miembros: true } },
        },
      });
    });
  }

  async obtenerFrenteTrabajo(id: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const frente = await tx.frenteTrabajo.findUnique({
        where: { id },
        include: {
          minera: { select: { id: true, nombre: true } },
          requerimientos: {
            include: {
              tag: { select: { id: true, nombre: true, categoria: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
          miembros: {
            include: {
              trabajador: {
                select: {
                  id: true,
                  nombres: true,
                  apellidos: true,
                  dni: true,
                },
              },
            },
            orderBy: { asignadoEn: 'asc' },
          },
        },
      });

      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      return frente;
    });
  }

  async actualizarFrenteTrabajo(id: string, dto: ActualizarFrenteTrabajoDto, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const frente = await tx.frenteTrabajo.findUnique({ where: { id } });
      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      if ((dto.estado ?? frente.estado) !== 'CERRADO' && frente.empresaId) {
        await verificarMineraActiva(tx, frente.empresaId, frente.mineraId);
      }

      const nuevaFechaInicio = dto.fechaInicio ? new Date(dto.fechaInicio) : frente.fechaInicio;
      const nuevaFechaFin = dto.fechaFin !== undefined ? (dto.fechaFin ? new Date(dto.fechaFin) : null) : frente.fechaFin;

      if (nuevaFechaFin && nuevaFechaFin < nuevaFechaInicio) {
        throw new ConflictException({
          error: {
            code: 'FECHA_FIN_INVALIDA',
            message: 'La fecha de fin no puede ser anterior a la fecha de inicio.',
          },
        });
      }

      const data: any = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.fechaInicio !== undefined) data.fechaInicio = new Date(dto.fechaInicio);
      if (dto.fechaFin !== undefined) data.fechaFin = dto.fechaFin ? new Date(dto.fechaFin) : null;
      if (dto.estado !== undefined) data.estado = dto.estado;

      return tx.frenteTrabajo.update({
        where: { id },
        data,
        include: {
          minera: { select: { id: true, nombre: true } },
          _count: { select: { miembros: true } },
        },
      });
    });
  }

  async eliminarFrenteTrabajo(id: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const frente = await tx.frenteTrabajo.findUnique({
        where: { id },
        include: { _count: { select: { miembros: true } } },
      });

      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      if (frente._count.miembros > 0) {
        throw new ConflictException({
          error: {
            code: 'FRENTE_CON_MIEMBROS',
            message: 'No se puede eliminar un frente de trabajo con miembros asignados. Elimine o reasigne los miembros primero.',
          },
        });
      }

      await tx.frenteTrabajo.delete({ where: { id } });
      return { success: true, message: 'Frente de trabajo eliminado correctamente.' };
    });
  }

  // ----------------------------------------------------
  // GESTIÓN DE MIEMBROS Y ASIGNACIONES
  // ----------------------------------------------------

  async listarMiembrosFrente(frenteTrabajoId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const frente = await tx.frenteTrabajo.findUnique({ where: { id: frenteTrabajoId } });
      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      return tx.frenteTrabajoMiembro.findMany({
        where: { frenteTrabajoId },
        include: {
          trabajador: {
            select: {
              id: true,
              nombres: true,
              apellidos: true,
              dni: true,
            },
          },
        },
        orderBy: { asignadoEn: 'asc' },
      });
    });
  }

  async actualizarMiembroFrente(
    frenteTrabajoId: string,
    miembroId: string,
    dto: ActualizarMiembroDto,
    actor: JwtPayload,
  ) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const miembro = await tx.frenteTrabajoMiembro.findFirst({
        where: { id: miembroId, frenteTrabajoId },
      });

      if (!miembro) {
        throw new NotFoundException({
          error: { code: 'MIEMBRO_NO_ENCONTRADO', message: 'El miembro no existe en este frente de trabajo.' },
        });
      }

      // Regla: Un solo líder por frente
      if (dto.rolEnFrente === RolEnFrente.LIDER && miembro.rolEnFrente !== RolEnFrente.LIDER) {
        const liderExistente = await tx.frenteTrabajoMiembro.findFirst({
          where: {
            frenteTrabajoId,
            rolEnFrente: RolEnFrente.LIDER,
            id: { not: miembroId },
          },
        });

        if (liderExistente) {
          throw new ConflictException({
            error: {
              code: 'LIDER_YA_EXISTE',
              message: 'El frente de trabajo ya cuenta con un líder asignado. Solo se permite un líder por frente.',
            },
          });
        }
      }

      return tx.frenteTrabajoMiembro.update({
        where: { id: miembroId },
        data: {
          ...(dto.rolEnFrente && { rolEnFrente: dto.rolEnFrente }),
          ...(dto.tipoAsignacion && { tipoAsignacion: dto.tipoAsignacion }),
        },
        include: {
          trabajador: {
            select: {
              id: true,
              nombres: true,
              apellidos: true,
              dni: true,
            },
          },
        },
      });
    });
  }

  async removerMiembroFrente(frenteTrabajoId: string, miembroId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const miembro = await tx.frenteTrabajoMiembro.findFirst({
        where: { id: miembroId, frenteTrabajoId },
      });

      if (!miembro) {
        throw new NotFoundException({
          error: { code: 'MIEMBRO_NO_ENCONTRADO', message: 'El miembro no existe en este frente de trabajo.' },
        });
      }

      await tx.frenteTrabajoMiembro.delete({ where: { id: miembroId } });
      return { success: true, message: 'Miembro removido exitosamente del frente de trabajo.' };
    });
  }

  async obtenerHistorialOverrides(frenteTrabajoId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const frente = await tx.frenteTrabajo.findUnique({ where: { id: frenteTrabajoId } });
      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      const miembrosConOverride = await tx.frenteTrabajoMiembro.findMany({
        where: {
          frenteTrabajoId,
          fueOverride: true,
        },
        include: {
          trabajador: {
            select: {
              id: true,
              nombres: true,
              apellidos: true,
              dni: true,
            },
          },
        },
        orderBy: { asignadoEn: 'desc' },
      });

      return {
        frenteTrabajoId,
        frenteNombre: frente.nombre,
        totalOverrides: miembrosConOverride.length,
        overrides: miembrosConOverride.map((m) => ({
          miembroId: m.id,
          trabajador: m.trabajador,
          rolEnFrente: m.rolEnFrente,
          tipoAsignacion: m.tipoAsignacion,
          asignadoEn: m.asignadoEn,
          overridePor: m.overridePor,
          overrideMotivo: m.overrideMotivo,
        })),
      };
    });
  }

  // ----------------------------------------------------
  // REQUERIMIENTOS POR ROL/TAG Y REPORTE DE DÉFICIT (SCRUM-20)
  // ----------------------------------------------------

  async listarRequerimientosFrente(frenteTrabajoId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      await this.asegurarFrenteExiste(tx, frenteTrabajoId);

      return tx.frenteTrabajoRequerimiento.findMany({
        where: { frenteTrabajoId },
        include: {
          tag: { select: { id: true, nombre: true, categoria: true } },
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  async crearRequerimientoFrente(frenteTrabajoId: string, dto: CrearRequerimientoFrenteDto, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const tagId = dto.tagId ?? null;
      const rolEnFrente = dto.rolEnFrente ?? null;

      if (!tagId && !rolEnFrente) {
        throw new BadRequestException({
          error: {
            code: 'REQUERIMIENTO_SIN_CRITERIO',
            message: 'Debe especificar al menos un tagId o un rolEnFrente para definir el requerimiento.',
          },
        });
      }

      await this.asegurarFrenteExiste(tx, frenteTrabajoId);

      if (tagId) {
        await this.asegurarTagExiste(tx, tagId);
      }

      await this.asegurarRequerimientoNoDuplicado(tx, frenteTrabajoId, tagId, rolEnFrente);

      return tx.frenteTrabajoRequerimiento.create({
        data: {
          frenteTrabajoId,
          tagId,
          rolEnFrente,
          cantidadRequerida: dto.cantidadRequerida,
        },
        include: {
          tag: { select: { id: true, nombre: true, categoria: true } },
        },
      });
    });
  }

  async actualizarRequerimientoFrente(
    frenteTrabajoId: string,
    requerimientoId: string,
    dto: ActualizarRequerimientoFrenteDto,
    actor: JwtPayload,
  ) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const existente = await tx.frenteTrabajoRequerimiento.findFirst({
        where: { id: requerimientoId, frenteTrabajoId },
      });

      if (!existente) {
        throw new NotFoundException({
          error: {
            code: 'REQUERIMIENTO_NO_ENCONTRADO',
            message: 'El requerimiento no existe en este frente de trabajo.',
          },
        });
      }

      const nuevoTagId = dto.tagId !== undefined ? dto.tagId : existente.tagId;
      const nuevoRol = dto.rolEnFrente !== undefined ? dto.rolEnFrente : existente.rolEnFrente;

      if (!nuevoTagId && !nuevoRol) {
        throw new BadRequestException({
          error: {
            code: 'REQUERIMIENTO_SIN_CRITERIO',
            message: 'El requerimiento debe conservar al menos un tagId o un rolEnFrente.',
          },
        });
      }

      if (dto.tagId) {
        await this.asegurarTagExiste(tx, dto.tagId);
      }

      if (nuevoTagId !== existente.tagId || nuevoRol !== existente.rolEnFrente) {
        await this.asegurarRequerimientoNoDuplicado(
          tx,
          frenteTrabajoId,
          nuevoTagId,
          nuevoRol,
          requerimientoId,
        );
      }

      return tx.frenteTrabajoRequerimiento.update({
        where: { id: requerimientoId },
        data: {
          ...(dto.tagId !== undefined && { tagId: dto.tagId }),
          ...(dto.rolEnFrente !== undefined && { rolEnFrente: dto.rolEnFrente }),
          ...(dto.cantidadRequerida !== undefined && { cantidadRequerida: dto.cantidadRequerida }),
        },
        include: {
          tag: { select: { id: true, nombre: true, categoria: true } },
        },
      });
    });
  }

  async eliminarRequerimientoFrente(frenteTrabajoId: string, requerimientoId: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const existente = await tx.frenteTrabajoRequerimiento.findFirst({
        where: { id: requerimientoId, frenteTrabajoId },
      });

      if (!existente) {
        throw new NotFoundException({
          error: {
            code: 'REQUERIMIENTO_NO_ENCONTRADO',
            message: 'El requerimiento no existe en este frente de trabajo.',
          },
        });
      }

      await tx.frenteTrabajoRequerimiento.delete({ where: { id: requerimientoId } });
      return { success: true, message: 'Requerimiento eliminado correctamente del frente de trabajo.' };
    });
  }

  async obtenerReporteDeficitFrente(frenteTrabajoId: string, query: ReporteDeficitQueryDto | undefined, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const frente = await tx.frenteTrabajo.findUnique({
        where: { id: frenteTrabajoId },
        include: this.includeFrenteParaDeficit(),
      });

      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      return calcularReporteDeficitFrente(frente, query?.soloAl100 ?? true);
    });
  }

  async obtenerReporteDeficitFrentes(filtros: ReporteDeficitFrentesQueryDto | undefined, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const where: Record<string, unknown> = {};
      if (filtros?.mineraId) {
        where.mineraId = filtros.mineraId;
      }
      if (filtros?.estado) {
        where.estado = filtros.estado;
      }

      const frentes = await tx.frenteTrabajo.findMany({
        where,
        orderBy: { fechaInicio: 'desc' },
        include: this.includeFrenteParaDeficit(),
      });

      return calcularReporteDeficitFrentes(frentes, {
        mineraId: filtros?.mineraId,
        estado: filtros?.estado,
        soloAl100: filtros?.soloAl100 ?? true,
      });
    });
  }

  private async asegurarFrenteExiste(tx: Prisma.TransactionClient, frenteTrabajoId: string) {
    const frente = await tx.frenteTrabajo.findUnique({ where: { id: frenteTrabajoId } });
    if (!frente) {
      throw new NotFoundException({
        error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
      });
    }
    return frente;
  }

  private async asegurarTagExiste(tx: Prisma.TransactionClient, tagId: string) {
    const tag = await tx.tag.findUnique({ where: { id: tagId } });
    if (!tag) {
      throw new NotFoundException({
        error: { code: 'TAG_NO_ENCONTRADO', message: 'El tag especificado no existe.' },
      });
    }
    return tag;
  }

  private async asegurarRequerimientoNoDuplicado(
    tx: Prisma.TransactionClient,
    frenteTrabajoId: string,
    tagId: string | null,
    rolEnFrente: RolEnFrente | null,
    excluirId?: string,
  ) {
    const duplicado = await tx.frenteTrabajoRequerimiento.findFirst({
      where: {
        frenteTrabajoId,
        tagId,
        rolEnFrente,
        ...(excluirId ? { id: { not: excluirId } } : {}),
      },
    });

    if (duplicado) {
      throw new ConflictException({
        error: {
          code: 'REQUERIMIENTO_DUPLICADO',
          message: 'Ya existe un requerimiento con esa combinación de tag y rol en el frente de trabajo.',
        },
      });
    }
  }

  private includeFrenteParaDeficit() {
    return {
      minera: { select: { id: true, nombre: true } },
      requerimientos: {
        include: {
          tag: { select: { id: true, nombre: true, categoria: true } },
        },
        orderBy: { createdAt: 'asc' as const },
      },
      miembros: {
        include: {
          trabajador: {
            select: {
              id: true,
              estadoGeneral: true,
              tags: {
                include: {
                  tag: { select: { id: true, nombre: true, categoria: true } },
                },
              },
              estadosContexto: {
                select: {
                  mineraId: true,
                  es100Porciento: true,
                  cargo: { select: { nombre: true } },
                },
              },
            },
          },
        },
      },
    };
  }

  // ----------------------------------------------------
  // BUSQUEDA Y ASIGNACIÓN CON RN-04
  // ----------------------------------------------------

  async buscarPorCompetencia(params: {
    tags: string[];
    mineraId: string;
    soloDisponibles100: boolean;
    cantidadRequerida?: number;
  }, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const trabajadores = await tx.trabajador.findMany({
        where: {
          estadoGeneral: 'ACTIVO',
          tags: { some: { tag: { nombre: { in: params.tags } } } },
          ...(params.soloDisponibles100 && {
            estadosContexto: { some: { mineraId: params.mineraId, es100Porciento: true } },
          }),
        },
        include: {
          tags: { include: { tag: true } },
          estadosContexto: { where: { mineraId: params.mineraId } },
        },
      });

      const resultado = trabajadores.map((t) => ({
        id: t.id,
        apellidosNombres: `${t.apellidos}, ${t.nombres}`,
        tags: t.tags.map((tt) => tt.tag.nombre),
        es100Porciento: t.estadosContexto[0]?.es100Porciento ?? false,
      }));

      return {
        criterio: params,
        cantidadRequerida: params.cantidadRequerida ?? null,
        cantidadEncontrada: resultado.length,
        deficit: params.cantidadRequerida ? Math.max(params.cantidadRequerida - resultado.length, 0) : null,
        trabajadores: resultado,
      };
    });
  }

  async agregarMiembro(frenteTrabajoId: string, dto: AgregarMiembroDto, actor: JwtPayload) {
    if (dto.forzarOverride && !ROLES_OVERRIDE.includes(actor.rol)) {
      throw new ForbiddenException({
        error: { code: 'OVERRIDE_NO_AUTORIZADO', message: 'Tu rol no puede forzar asignaciones.' },
      });
    }

    return this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
      const frente = await tx.frenteTrabajo.findUnique({ where: { id: frenteTrabajoId } });
      if (!frente) {
        throw new NotFoundException({
          error: { code: 'FRENTE_NO_ENCONTRADO', message: 'El frente de trabajo no existe.' },
        });
      }

      await validarMiembroDeEmpresa(tx, dto.trabajadorId, frente.empresaId, frente.mineraId);

      if (dto.rolEnFrente === RolEnFrente.LIDER) {
        const liderExistente = await tx.frenteTrabajoMiembro.findFirst({
          where: { frenteTrabajoId, rolEnFrente: RolEnFrente.LIDER },
        });
        if (liderExistente && liderExistente.trabajadorId !== dto.trabajadorId) {
          throw new ConflictException({
            error: {
              code: 'LIDER_YA_EXISTE',
              message: 'El frente de trabajo ya cuenta con un líder asignado. Solo se permite un líder por frente.',
            },
          });
        }
      }

      const estadoContexto = await tx.trabajadorEstadoContexto.findFirst({
        where: { trabajadorId: dto.trabajadorId, mineraId: frente.mineraId },
      });
      const vencimientos = await this.vencimientos.evaluar(tx, {
        trabajadorId: dto.trabajadorId, mineraId: frente.mineraId,
        fechaInicio: frente.fechaInicio, fechaFin: frente.fechaFin,
      });
      const requiereOverride = vencimientos.requiereOverride || !estadoContexto?.es100Porciento;
      const alerta = { ...vencimientos, requiereOverride };
      const motivo = dto.overrideMotivo?.trim() ?? '';

      if (requiereOverride && !dto.forzarOverride) {
        if (vencimientos.codigo === 'CARGO_NO_DETERMINADO') {
          throw new ConflictException({
            error: {
              code: vencimientos.codigo,
              message: 'No se pudo determinar el cargo de acreditación en esta minera. Regulariza el cargo o autoriza la excepción con un motivo.',
              detalle: alerta,
            },
          });
        }
        throw new ConflictException({
          error: {
            code: 'TRABAJADOR_NO_DISPONIBLE',
            message: vencimientos.requiereOverride
              ? 'El trabajador tiene documentos requeridos con alertas para las fechas del frente.'
              : 'El trabajador no está 100% habilitado para esta minera.',
            detalle: alerta,
          },
        });
      }
      if (requiereOverride && !motivo) {
        throw new BadRequestException({
          error: { code: 'OVERRIDE_MOTIVO_REQUERIDO', message: 'Indica el motivo de la asignación excepcional.' },
        });
      }

      const miembro = await tx.frenteTrabajoMiembro.create({
        data: {
          frenteTrabajoId,
          trabajadorId: dto.trabajadorId,
          rolEnFrente: dto.rolEnFrente,
          tipoAsignacion: dto.tipoAsignacion,
          fueOverride: requiereOverride,
          overridePor: requiereOverride ? actor.usuarioId : null,
          overrideMotivo: requiereOverride ? motivo : null,
        },
      });
      if (requiereOverride) {
        await tx.auditoriaLog.create({
          data: {
            usuarioId: actor.usuarioId,
            accion: 'OVERRIDE_ASIGNACION',
            entidad: 'frente_trabajo_miembro',
            entidadId: miembro.id,
            detalle: {
              trabajadorId: dto.trabajadorId,
              motivo,
              ...(vencimientos.codigo && { codigoAlerta: vencimientos.codigo }),
            },
          },
        });
      }
      return {
        id: miembro.id,
        trabajadorId: miembro.trabajadorId,
        estadoAsignacion: miembro.fueOverride ? 'CONFIRMADA_CON_OVERRIDE' : 'CONFIRMADA',
        alerta,
      };
    });
  }
}
