import { JwtPayload } from '../../common/decorators/current-user.decorator';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RecalculoEstadoService } from '../services/recalculo-estado.service';
import {
  ActualizarCargoDto,
  ActualizarDocumentoTipoDto,
  ActualizarMineraDto,
  ActualizarRequisitoMatrizDto,
  ConfigurarTemaMineraDto,
  CrearCargoDto,
  CrearDocumentoTipoDto,
  CrearMineraDto,
  HistorialMatrizQueryDto,
  ListarMatrizRequisitosQueryDto,
  PublicarVersionMatrizDto,
} from './matriz-config.dto';

@Injectable()
export class MatrizConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recalculoService: RecalculoEstadoService,
  ) {}

  // ----------------------------------------------------
  // MINERAS Y TEMA CONFIGURABLE
  // ----------------------------------------------------

  async listarMineras() {
    return this.prisma.minera.findMany({
      include: { tema: true },
      orderBy: { nombre: 'asc' },
    });
  }

  async obtenerMinera(id: string) {
    const minera = await this.prisma.minera.findUnique({
      where: { id },
      include: { tema: true },
    });
    if (!minera) {
      throw new NotFoundException({
        error: { code: 'MINERA_NO_ENCONTRADA', message: 'La empresa minera no existe.' },
      });
    }
    return minera;
  }

  async crearMinera(dto: CrearMineraDto) {
    const existente = await this.prisma.minera.findUnique({ where: { nombre: dto.nombre } });
    if (existente) {
      throw new ConflictException({
        error: { code: 'MINERA_DUPLICADA', message: `Ya existe una minera con el nombre "${dto.nombre}".` },
      });
    }

    return this.prisma.minera.create({
      data: {
        nombre: dto.nombre,
        colorPrimario: dto.colorPrimario ?? null,
        colorSecundario: dto.colorSecundario ?? null,
        logoUrl: dto.logoUrl ?? null,
        ...(dto.tema
          ? {
              tema: {
                create: {
                  colorHex: dto.tema.colorHex,
                  tipografia: dto.tema.tipografia ?? null,
                  modo: dto.tema.modo ?? 'claro',
                },
              },
            }
          : {}),
      },
      include: { tema: true },
    });
  }

  async actualizarMinera(id: string, dto: ActualizarMineraDto) {
    await this.obtenerMinera(id);

    if (dto.nombre) {
      const otra = await this.prisma.minera.findFirst({
        where: { nombre: dto.nombre, id: { not: id } },
      });
      if (otra) {
        throw new ConflictException({
          error: { code: 'MINERA_DUPLICADA', message: `Ya existe otra minera con el nombre "${dto.nombre}".` },
        });
      }
    }

    return this.prisma.minera.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined && { nombre: dto.nombre }),
        ...(dto.colorPrimario !== undefined && { colorPrimario: dto.colorPrimario }),
        ...(dto.colorSecundario !== undefined && { colorSecundario: dto.colorSecundario }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
        ...(dto.tema
          ? {
              tema: {
                upsert: {
                  create: {
                    colorHex: dto.tema.colorHex,
                    tipografia: dto.tema.tipografia ?? null,
                    modo: dto.tema.modo ?? 'claro',
                  },
                  update: {
                    colorHex: dto.tema.colorHex,
                    ...(dto.tema.tipografia !== undefined && { tipografia: dto.tema.tipografia }),
                    ...(dto.tema.modo !== undefined && { modo: dto.tema.modo }),
                  },
                },
              },
            }
          : {}),
      },
      include: { tema: true },
    });
  }

  async configurarTemaMinera(mineraId: string, dto: ConfigurarTemaMineraDto) {
    await this.obtenerMinera(mineraId);

    return this.prisma.mineraTema.upsert({
      where: { mineraId },
      create: {
        mineraId,
        colorHex: dto.colorHex,
        tipografia: dto.tipografia ?? null,
        modo: dto.modo ?? 'claro',
      },
      update: {
        colorHex: dto.colorHex,
        ...(dto.tipografia !== undefined && { tipografia: dto.tipografia }),
        ...(dto.modo !== undefined && { modo: dto.modo }),
      },
    });
  }

  async eliminarMinera(id: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const minera = await tx.minera.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              empresas: true,
              matrizRequisitos: true,
              frentesTrabajo: true,
              convoyes: true,
              estadosContexto: true,
            },
          },
        },
      });

      if (!minera) {
        throw new NotFoundException({
          error: { code: 'MINERA_NO_ENCONTRADA', message: 'La empresa minera no existe.' },
        });
      }

      const totalReferencias =
        minera._count.empresas +
        minera._count.matrizRequisitos +
        minera._count.frentesTrabajo +
        minera._count.convoyes +
        minera._count.estadosContexto;

      if (totalReferencias > 0) {
        throw new ConflictException({
          error: {
            code: 'MINERA_EN_USO',
            message: 'No se puede eliminar la minera porque tiene empresas, matrices o frentes asociados.',
          },
        });
      }

      await tx.mineraTema.deleteMany({ where: { mineraId: id } });
      await tx.minera.delete({ where: { id } });

      return { success: true, message: 'Minera eliminada correctamente.' };
    });
  }

  // ----------------------------------------------------
  // CARGOS
  // ----------------------------------------------------

  async listarCargos() {
    return this.prisma.cargo.findMany({ orderBy: { nombre: 'asc' } });
  }

  async obtenerCargo(id: string) {
    const cargo = await this.prisma.cargo.findUnique({ where: { id } });
    if (!cargo) {
      throw new NotFoundException({
        error: { code: 'CARGO_NO_ENCONTRADO', message: 'El cargo especificado no existe.' },
      });
    }
    return cargo;
  }

  async crearCargo(dto: CrearCargoDto) {
    const existente = await this.prisma.cargo.findUnique({ where: { nombre: dto.nombre } });
    if (existente) {
      throw new ConflictException({
        error: { code: 'CARGO_DUPLICADO', message: `Ya existe un cargo con el nombre "${dto.nombre}".` },
      });
    }

    return this.prisma.cargo.create({
      data: {
        nombre: dto.nombre,
        descripcion: dto.descripcion ?? null,
      },
    });
  }

  async actualizarCargo(id: string, dto: ActualizarCargoDto) {
    await this.obtenerCargo(id);

    if (dto.nombre) {
      const otro = await this.prisma.cargo.findFirst({
        where: { nombre: dto.nombre, id: { not: id } },
      });
      if (otro) {
        throw new ConflictException({
          error: { code: 'CARGO_DUPLICADO', message: `Ya existe otro cargo con el nombre "${dto.nombre}".` },
        });
      }
    }

    return this.prisma.cargo.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined && { nombre: dto.nombre }),
        ...(dto.descripcion !== undefined && { descripcion: dto.descripcion }),
      },
    });
  }

  async eliminarCargo(id: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const cargo = await tx.cargo.findUnique({
        where: { id },
        include: {
          _count: { select: { matrizRequisitos: true, estadosContexto: true } },
        },
      });

      if (!cargo) {
        throw new NotFoundException({
          error: { code: 'CARGO_NO_ENCONTRADO', message: 'El cargo especificado no existe.' },
        });
      }

      if (cargo._count.matrizRequisitos + cargo._count.estadosContexto > 0) {
        throw new ConflictException({
          error: {
            code: 'CARGO_EN_USO',
            message: 'No se puede eliminar el cargo porque está asociado a matrices de requisitos o estados.',
          },
        });
      }

      await tx.cargo.delete({ where: { id } });
      return { success: true, message: 'Cargo eliminado correctamente.' };
    });
  }

  // ----------------------------------------------------
  // TIPOS DE DOCUMENTO
  // ----------------------------------------------------

  async listarDocumentosTipo() {
    return this.prisma.documentoTipo.findMany({ orderBy: { nombre: 'asc' } });
  }

  async obtenerDocumentoTipo(id: string) {
    const tipo = await this.prisma.documentoTipo.findUnique({ where: { id } });
    if (!tipo) {
      throw new NotFoundException({
        error: { code: 'DOCUMENTO_TIPO_NO_ENCONTRADO', message: 'El tipo de documento no existe.' },
      });
    }
    return tipo;
  }

  async crearDocumentoTipo(dto: CrearDocumentoTipoDto) {
    return this.prisma.documentoTipo.create({
      data: {
        nombre: dto.nombre,
        categoria: dto.categoria,
        ventanaAlertaDias: dto.ventanaAlertaDias ?? 30,
        requiereVencimiento: dto.requiereVencimiento ?? true,
      },
    });
  }

  async actualizarDocumentoTipo(id: string, dto: ActualizarDocumentoTipoDto) {
    await this.obtenerDocumentoTipo(id);

    return this.prisma.documentoTipo.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined && { nombre: dto.nombre }),
        ...(dto.categoria !== undefined && { categoria: dto.categoria }),
        ...(dto.ventanaAlertaDias !== undefined && { ventanaAlertaDias: dto.ventanaAlertaDias }),
        ...(dto.requiereVencimiento !== undefined && { requiereVencimiento: dto.requiereVencimiento }),
      },
    });
  }

  async eliminarDocumentoTipo(id: string, actor: JwtPayload) {
    return this.prisma.withRlsContext(actor, async (tx) => {
      const tipo = await tx.documentoTipo.findUnique({
        where: { id },
        include: {
          _count: { select: { matrizRequisitos: true, documentos: true } },
        },
      });

      if (!tipo) {
        throw new NotFoundException({
          error: { code: 'DOCUMENTO_TIPO_NO_ENCONTRADO', message: 'El tipo de documento no existe.' },
        });
      }

      if (tipo._count.matrizRequisitos + tipo._count.documentos > 0) {
        throw new ConflictException({
          error: {
            code: 'DOCUMENTO_TIPO_EN_USO',
            message: 'No se puede eliminar el tipo de documento porque está en uso en matrices o documentos cargados.',
          },
        });
      }

      await tx.documentoTipo.delete({ where: { id } });
      return { success: true, message: 'Tipo de documento eliminado correctamente.' };
    });
  }

  // ----------------------------------------------------
  // MATRIZ DE REQUISITOS CON VERSIONADO Y RECÁLCULO
  // ----------------------------------------------------

  async listarMatrizRequisitos(query?: ListarMatrizRequisitosQueryDto) {
    const soloVigentes = query?.soloVigentes ?? true;
    const ahora = new Date();

    const where: Record<string, unknown> = {
      ...(query?.mineraId && { mineraId: query.mineraId }),
      ...(query?.cargoId && { cargoId: query.cargoId }),
      ...(query?.version !== undefined && { version: query.version }),
      ...(soloVigentes && query?.version === undefined
        ? {
            vigenteDesde: { lte: ahora },
            OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: ahora } }],
          }
        : {}),
    };

    const filas = await this.prisma.matrizRequisito.findMany({
      where,
      include: {
        minera: { select: { id: true, nombre: true } },
        cargo: { select: { id: true, nombre: true } },
        documentoTipo: true,
      },
      orderBy: [{ version: 'desc' }, { documentoTipo: { nombre: 'asc' } }],
    });

    if (!soloVigentes || query?.version !== undefined) {
      return filas;
    }

    // Para cada par (mineraId, cargoId), conservar únicamente la versión vigente más reciente
    const maxVersionPorPar = new Map<string, number>();
    for (const f of filas) {
      const clave = `${f.mineraId}:${f.cargoId}`;
      const actual = maxVersionPorPar.get(clave) ?? 0;
      if (f.version > actual) {
        maxVersionPorPar.set(clave, f.version);
      }
    }

    return filas.filter((f) => f.version === maxVersionPorPar.get(`${f.mineraId}:${f.cargoId}`));
  }

  async obtenerHistorialMatriz(query: HistorialMatrizQueryDto) {
    await Promise.all([this.obtenerMinera(query.mineraId), this.obtenerCargo(query.cargoId)]);

    const filas = await this.prisma.matrizRequisito.findMany({
      where: { mineraId: query.mineraId, cargoId: query.cargoId },
      include: { documentoTipo: true },
      orderBy: [{ version: 'desc' }, { documentoTipo: { nombre: 'asc' } }],
    });

    const porVersion = new Map<
      number,
      {
        version: number;
        vigenteDesde: Date;
        vigenteHasta: Date | null;
        activa: boolean;
        requisitos: typeof filas;
      }
    >();

    for (const f of filas) {
      const entrada = porVersion.get(f.version);
      if (!entrada) {
        porVersion.set(f.version, {
          version: f.version,
          vigenteDesde: f.vigenteDesde,
          vigenteHasta: f.vigenteHasta,
          activa: f.vigenteHasta === null,
          requisitos: [f],
        });
      } else {
        entrada.requisitos.push(f);
      }
    }

    return {
      mineraId: query.mineraId,
      cargoId: query.cargoId,
      totalVersiones: porVersion.size,
      versiones: Array.from(porVersion.values()),
    };
  }

  /**
   * Publica una nueva versión de la matriz para (mineraId, cargoId),
   * cerrando la vigencia de la versión anterior sin modificar su histórico,
   * y recalcula los estados de los trabajadores afectados.
   */
  async publicarVersionMatriz(dto: PublicarVersionMatrizDto) {
    const idsTipo = dto.requisitos.map((r) => r.documentoTipoId);
    if (new Set(idsTipo).size !== idsTipo.length) {
      throw new BadRequestException({
        error: {
          code: 'DOCUMENTO_TIPO_DUPLICADO_EN_MATRIZ',
          message: 'No se puede repetir el mismo documentoTipoId dentro de una misma versión de matriz.',
        },
      });
    }

    await Promise.all([this.obtenerMinera(dto.mineraId), this.obtenerCargo(dto.cargoId)]);

    if (idsTipo.length > 0) {
      const tiposEncontrados = await this.prisma.documentoTipo.findMany({
        where: { id: { in: idsTipo } },
        select: { id: true },
      });
      if (tiposEncontrados.length !== idsTipo.length) {
        throw new NotFoundException({
          error: {
            code: 'DOCUMENTO_TIPO_NO_ENCONTRADO',
            message: 'Uno o más documentoTipoId especificados no existen.',
          },
        });
      }
    }

    const ahora = new Date();
    const resultado = await this.crearNuevaVersionInterna(
      dto.mineraId,
      dto.cargoId,
      dto.requisitos.map((r) => ({
        documentoTipoId: r.documentoTipoId,
        obligatorio: r.obligatorio ?? true,
      })),
      ahora,
    );

    const recalculo = await this.recalculoService.recalcularPorMatriz(
      dto.mineraId,
      dto.cargoId,
      ahora,
    );

    return {
      ...resultado,
      recalculo,
    };
  }

  /**
   * Actualiza un requisito existente generando una nueva versión de la matriz
   * para mantener intacto el histórico de la versión anterior.
   */
  async actualizarRequisitoMatriz(id: string, dto: ActualizarRequisitoMatrizDto) {
    const actual = await this.prisma.matrizRequisito.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException({
        error: { code: 'REQUISITO_MATRIZ_NO_ENCONTRADO', message: 'El requisito de matriz no existe.' },
      });
    }

    const vigentes = await this.obtenerVersionActivaActual(actual.mineraId, actual.cargoId);
    const items = vigentes.map((r) => ({
      documentoTipoId: r.documentoTipoId,
      obligatorio: r.id === id ? dto.obligatorio : r.obligatorio,
    }));

    const ahora = new Date();
    const resultado = await this.crearNuevaVersionInterna(actual.mineraId, actual.cargoId, items, ahora);
    const recalculo = await this.recalculoService.recalcularPorMatriz(
      actual.mineraId,
      actual.cargoId,
      ahora,
    );

    return {
      ...resultado,
      recalculo,
    };
  }

  /**
   * Elimina un requisito de la matriz vigente generando una nueva versión sin él,
   * preservando el histórico completo de versiones anteriores.
   */
  async eliminarRequisitoMatriz(id: string) {
    const actual = await this.prisma.matrizRequisito.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException({
        error: { code: 'REQUISITO_MATRIZ_NO_ENCONTRADO', message: 'El requisito de matriz no existe.' },
      });
    }

    const vigentes = await this.obtenerVersionActivaActual(actual.mineraId, actual.cargoId);
    const items = vigentes
      .filter((r) => r.id !== id && r.documentoTipoId !== actual.documentoTipoId)
      .map((r) => ({
        documentoTipoId: r.documentoTipoId,
        obligatorio: r.obligatorio,
      }));

    const ahora = new Date();
    const resultado = await this.crearNuevaVersionInterna(actual.mineraId, actual.cargoId, items, ahora);
    const recalculo = await this.recalculoService.recalcularPorMatriz(
      actual.mineraId,
      actual.cargoId,
      ahora,
    );

    return {
      ...resultado,
      recalculo,
    };
  }

  private async obtenerVersionActivaActual(mineraId: string, cargoId: string) {
    const activas = await this.prisma.matrizRequisito.findMany({
      where: { mineraId, cargoId, vigenteHasta: null },
      orderBy: { version: 'desc' },
    });
    if (activas.length === 0) {
      return [];
    }
    const maxV = Math.max(...activas.map((r) => r.version));
    return activas.filter((r) => r.version === maxV);
  }

  private async crearNuevaVersionInterna(
    mineraId: string,
    cargoId: string,
    items: Array<{ documentoTipoId: string; obligatorio: boolean }>,
    ahora: Date,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const ultima = await tx.matrizRequisito.findFirst({
        where: { mineraId, cargoId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nuevaVersion = (ultima?.version ?? 0) + 1;

      await tx.matrizRequisito.updateMany({
        where: { mineraId, cargoId, vigenteHasta: null },
        data: { vigenteHasta: ahora },
      });

      const creados = [];
      for (const item of items) {
        const fila = await tx.matrizRequisito.create({
          data: {
            mineraId,
            cargoId,
            documentoTipoId: item.documentoTipoId,
            obligatorio: item.obligatorio,
            version: nuevaVersion,
            vigenteDesde: ahora,
            vigenteHasta: null,
          },
          include: { documentoTipo: true },
        });
        creados.push(fila);
      }

      return {
        mineraId,
        cargoId,
        version: nuevaVersion,
        vigenteDesde: ahora,
        totalRequisitos: creados.length,
        requisitos: creados,
      };
    });
  }
}
