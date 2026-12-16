import { Documento, Prisma, RolUsuario } from '@prisma/client';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { AvisosVencimientoService } from '../notificaciones/avisos-vencimiento.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { CrearDocumentoDto } from './dto/crear-documento.dto';
import { calcularEstadoSemaforo } from '../common/utils/semaforo.util';
import { RecalculoEstadoService } from './services/recalculo-estado.service';
import { LIMITE_ARCHIVO_BYTES } from './constants/documentos.constants';
import { huellaObjeto } from '../common/storage/huella-objeto';

@Injectable()
export class AcreditacionService {
  private readonly logger = new Logger(AcreditacionService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly recalculoService: RecalculoEstadoService,
    private readonly avisos: AvisosVencimientoService,
  ) {}

  async crearDocumento(dto: CrearDocumentoDto, actor: JwtPayload) {
    const limitadoAEmpresa = actor.rol === RolUsuario.RRHH || actor.rol === RolUsuario.OPERACIONES;
    const titular = actor.rol === RolUsuario.TRABAJADOR && actor.trabajadorId === dto.trabajadorId;
    if (!(titular || actor.rol === RolUsuario.SUPER_ADMIN || (limitadoAEmpresa && actor.empresaId))) {
      throw this.cargaDenegada();
    }
    const tipo = await this.prisma.withRlsContext(actor, async (tx) => {
      const trabajador = await tx.trabajador.findUnique({
        where: { id: dto.trabajadorId },
        select: { empresaId: true },
      });
      if (!trabajador) {
        throw new NotFoundException({
          error: { code: 'TRABAJADOR_NO_ENCONTRADO', message: 'El trabajador indicado no existe.' },
        });
      }
      if (limitadoAEmpresa && trabajador.empresaId !== actor.empresaId) throw this.cargaDenegada();
      if (dto.reemplazaDocumentoId) {
        const anterior = await tx.documento.findFirst({
          where: { id: dto.reemplazaDocumentoId, trabajadorId: dto.trabajadorId,
            documentoTipoId: dto.documentoTipoId, reemplazadoPor: null },
          select: { id: true },
        });
        if (!anterior) throw this.renovacionNoDisponible();
      }
      return tx.documentoTipo.findUnique({ where: { id: dto.documentoTipoId } });
    });
    if (!tipo) {
      throw new NotFoundException({
        error: { code: 'DOCUMENTO_TIPO_NO_EXISTE', message: 'Tipo de documento inválido.' },
      });
    }

    this.validarTamanoArchivo(dto.archivoBase64);

    if (tipo.requiereVencimiento && !dto.fechaVencimiento) {
      throw new BadRequestException({
        error: { code: 'VENCIMIENTO_REQUERIDO', message: 'Este tipo de documento requiere fecha de vencimiento.' },
      });
    }

    const fechaVencimiento = dto.fechaVencimiento ? new Date(dto.fechaVencimiento) : null;
    const { estado } = calcularEstadoSemaforo(fechaVencimiento, tipo.ventanaAlertaDias, tipo.requiereVencimiento);

    const fileKey = await this.storageService.subirArchivoBase64(
      dto.archivoBase64,
      dto.trabajadorId,
      dto.documentoTipoId,
    );

    let escrituraPreparada = false;
    let documento: Documento;
    try {
      documento = await this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
        const creado = await tx.documento.create({
          data: {
            trabajadorId: dto.trabajadorId,
            documentoTipoId: dto.documentoTipoId,
            archivoUrl: fileKey,
            fechaEmision: dto.fechaEmision ? new Date(dto.fechaEmision) : null,
            fechaVencimiento,
            estadoSemaforo: estado,
            reemplazaDocumentoId: dto.reemplazaDocumentoId,
            subidoPor: actor.usuarioId,
          },
        });
        await this.avisos.registrar(tx, creado, tipo, creado.createdAt);
        escrituraPreparada = true;
        return creado;
      });
    } catch (error) {
      if (escrituraPreparada) {
        // PostgreSQL pudo confirmar la transacción antes de perderse la respuesta.
        this.logger.warn(`Confirmación de escritura incierta. Conciliar objeto ${huellaObjeto(fileKey)}.`);
      } else {
        try {
          await this.storageService.eliminarArchivo(fileKey);
        } catch {
          this.logger.error(`Falló la limpieza de la subida. Conciliar objeto ${huellaObjeto(fileKey)}.`);
        }
      }
      if (dto.reemplazaDocumentoId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
          && Array.isArray(error.meta?.target) && error.meta.target.includes('reemplaza_documento_id')) {
        throw this.renovacionNoDisponible();
      }
      throw error;
    }

    // Recalcular inmediatamente los contextos del trabajador tras la subida
    try {
      await this.recalculoService.recalcularTrabajador(dto.trabajadorId);
    } catch {
      this.logger.error('El documento se guardó, pero el recálculo de acreditación no pudo completarse.');
    }

    const signedUrl = await this.storageService.obtenerUrlFirmadaLectura(fileKey);

    return {
      id: documento.id,
      estadoSemaforo: documento.estadoSemaforo,
      archivoUrl: signedUrl,
      mensaje: 'Documento registrado y almacenado correctamente',
    };
  }

  private cargaDenegada() {
    return new ForbiddenException({
      error: { code: 'CARGA_DOCUMENTO_NO_AUTORIZADA', message: 'No tienes permiso para cargar documentos en este expediente.' },
    });
  }

  private renovacionNoDisponible() {
    return new ConflictException({
      error: { code: 'RENOVACION_NO_DISPONIBLE', message: 'El documento elegido ya no está disponible para renovar. Actualiza la lista.' },
    });
  }

  private validarTamanoArchivo(base64: string) {
    if (Buffer.byteLength(base64, 'base64') > LIMITE_ARCHIVO_BYTES) {
      throw new PayloadTooLargeException({
        error: { code: 'ARCHIVO_MUY_GRANDE', message: 'El archivo excede el tamaño máximo permitido (10 MiB).' },
      });
    }
  }
}
