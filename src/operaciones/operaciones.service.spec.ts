import { VencimientosProgramacionService } from './vencimientos-programacion.service';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { OperacionesService } from './operaciones.service';
import { PrismaService } from '../prisma/prisma.service';
import { RolEnFrente, TipoAsignacion } from '@prisma/client';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { AgregarMiembroDto } from './dto/agregar-miembro.dto';

describe('OperacionesService.agregarMiembro (RN-04 — Programación restrictiva y override)', () => {
  let service: OperacionesService;
  let prismaMock: any;
  let txMock: any;
  let evaluar: jest.SpyInstance;
  const sinAlertas = { requiereOverride: false, documentosBloqueantes: [], documentosFaltantes: [] };

  const frenteId = '11111111-1111-4111-8111-111111111111';
  const mineraId = '22222222-2222-4222-8222-222222222222';
  const trabajadorId = '33333333-3333-4333-8333-333333333333';
  const usuarioId = '44444444-4444-4444-8444-444444444444';
  const miembroCreadoId = '55555555-5555-4555-8555-555555555555';

  const actorOperaciones: JwtPayload = {
    usuarioId,
    email: 'operaciones@minera.pe',
    rol: 'OPERACIONES',
    empresaId: '66666666-6666-4666-8666-666666666666',
    trabajadorId: null,
  };

  const dtoBase: AgregarMiembroDto = {
    trabajadorId,
    rolEnFrente: RolEnFrente.AYUDANTE,
    tipoAsignacion: TipoAsignacion.FIJO,
    forzarOverride: false,
  };

  const frenteMock = {
    id: frenteId,
    empresaId: actorOperaciones.empresaId,
    mineraId,
    nombre: 'Frente Norte - Tajo Abierto',
    fechaInicio: new Date('2026-11-01'),
    fechaFin: new Date('2026-11-10'),
  };

  beforeEach(() => {
    txMock = {
      $executeRaw: jest.fn(),
      empresaMinera: { findUnique: jest.fn().mockResolvedValue({ activo: true }) },
      trabajador: { findUnique: jest.fn().mockResolvedValue({ id: trabajadorId }) },
      frenteTrabajo: { findUnique: jest.fn().mockResolvedValue(frenteMock) },
      trabajadorEstadoContexto: { findFirst: jest.fn() },
      frenteTrabajoMiembro: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: miembroCreadoId,
          frenteTrabajoId: frenteId,
          trabajadorId,
          rolEnFrente: RolEnFrente.AYUDANTE,
          tipoAsignacion: TipoAsignacion.FIJO,
          fueOverride: false,
          overridePor: null,
          overrideMotivo: null,
        }),
      },
      auditoriaLog: {
        create: jest.fn().mockResolvedValue({
          id: 'auditoria-uuid',
        }),
      },
    };

    prismaMock = { withRlsContext: jest.fn(async (_actor, callback) => callback(txMock)) };
    const vencimientos = new VencimientosProgramacionService();
    evaluar = jest.spyOn(vencimientos, 'evaluar').mockResolvedValue(sinAlertas);
    service = new OperacionesService(prismaMock as unknown as PrismaService, vencimientos);
  });

  describe('S1 — Validación de existencia del frente de trabajo', () => {
    it('lanza NotFoundException con FRENTE_NO_ENCONTRADO si el frente no existe', async () => {
      txMock.frenteTrabajo.findUnique.mockResolvedValue(null);

      await expect(service.agregarMiembro(frenteId, dtoBase, actorOperaciones)).rejects.toThrow(
        NotFoundException,
      );

      try {
        await service.agregarMiembro(frenteId, dtoBase, actorOperaciones);
      } catch (error) {
        expect(error).toBeInstanceOf(NotFoundException);
        expect((error as NotFoundException).getResponse()).toEqual({
          error: {
            code: 'FRENTE_NO_ENCONTRADO',
            message: 'El frente de trabajo no existe.',
          },
        });
      }

      expect(txMock.frenteTrabajo.findUnique).toHaveBeenCalledWith({
        where: { id: frenteId },
      });
      expect(txMock.trabajadorEstadoContexto.findFirst).not.toHaveBeenCalled();
      expect(txMock.frenteTrabajoMiembro.create).not.toHaveBeenCalled();
    });
  });

  describe('S2 — Consulta de habilitación contextualizada', () => {
    it('consulta trabajadorEstadoContexto con el trabajadorId y la mineraId del frente', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: true,
      });

      await service.agregarMiembro(frenteId, dtoBase, actorOperaciones);

      expect(txMock.trabajadorEstadoContexto.findFirst).toHaveBeenCalledWith({
        where: { trabajadorId, mineraId },
      });
    });
  });

  describe('Bloqueo por habilitación o vencimientos', () => {
    const documento = {
      documentoTipoId: 'licencia', documentoTipo: 'Licencia', estado: 'AMARILLO',
      fechaVencimiento: new Date('2026-11-05'), diasDiferencia: 4,
    };

    it.each([{ es100Porciento: false }, null])('conserva el bloqueo de RN-04 con contexto %p', async estado => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue(estado);
      await expect(service.agregarMiembro(frenteId, dtoBase, actorOperaciones)).rejects.toMatchObject({
        response: { error: { code: 'TRABAJADOR_NO_DISPONIBLE', detalle: { ...sinAlertas, requiereOverride: true } } },
      });
      expect(txMock.frenteTrabajoMiembro.create).not.toHaveBeenCalled();
      expect(txMock.auditoriaLog.create).not.toHaveBeenCalled();
    });

    it('bloquea por fechas incluso si el contexto guardado indica 100 %', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({ es100Porciento: true });
      evaluar.mockResolvedValue({ ...sinAlertas, requiereOverride: true, documentosBloqueantes: [documento] });
      await expect(service.agregarMiembro(frenteId, dtoBase, actorOperaciones)).rejects.toMatchObject({
        response: { error: { code: 'TRABAJADOR_NO_DISPONIBLE', detalle: { requiereOverride: true, documentosBloqueantes: [documento] } } },
      });
      expect(prismaMock.withRlsContext).toHaveBeenCalledWith(actorOperaciones, expect.any(Function));
      expect(evaluar).toHaveBeenCalledWith(txMock, { trabajadorId, mineraId, fechaInicio: frenteMock.fechaInicio, fechaFin: frenteMock.fechaFin });
      expect(txMock.frenteTrabajoMiembro.create).not.toHaveBeenCalled();
    });

    it('exige motivo y audita el override causado por una alerta aunque el trabajador figure habilitado', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({ es100Porciento: true });
      evaluar.mockResolvedValue({ ...sinAlertas, requiereOverride: true, documentosBloqueantes: [documento] });
      await expect(service.agregarMiembro(frenteId, { ...dtoBase, forzarOverride: true, overrideMotivo: '  ' }, actorOperaciones))
        .rejects.toThrow(BadRequestException);
      expect(txMock.frenteTrabajoMiembro.create).not.toHaveBeenCalled();
      txMock.frenteTrabajoMiembro.create.mockResolvedValue({ id: miembroCreadoId, trabajadorId, fueOverride: true });
      await expect(service.agregarMiembro(frenteId, { ...dtoBase, forzarOverride: true, overrideMotivo: ' Cobertura excepcional ' }, actorOperaciones))
        .resolves.toMatchObject({ estadoAsignacion: 'CONFIRMADA_CON_OVERRIDE', alerta: { requiereOverride: true, documentosBloqueantes: [documento] } });
      expect(txMock.auditoriaLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
        entidadId: miembroCreadoId, accion: 'OVERRIDE_ASIGNACION', detalle: { trabajadorId, motivo: 'Cobertura excepcional' },
      }) });
    });
  });

  describe('S4 — Asignación exitosa de trabajador habilitado (sin override)', () => {
    it('crea el miembro con estado CONFIRMADA y sin datos de override ni auditoría', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: true,
      });

      const resultado = await service.agregarMiembro(frenteId, dtoBase, actorOperaciones);

      expect(resultado).toEqual({
        id: miembroCreadoId,
        trabajadorId,
        estadoAsignacion: 'CONFIRMADA',
        alerta: sinAlertas,
      });

      expect(txMock.frenteTrabajoMiembro.create).toHaveBeenCalledWith({
        data: {
          frenteTrabajoId: frenteId,
          trabajadorId,
          rolEnFrente: RolEnFrente.AYUDANTE,
          tipoAsignacion: TipoAsignacion.FIJO,
          fueOverride: false,
          overridePor: null,
          overrideMotivo: null,
        },
      });
      expect(txMock.auditoriaLog.create).not.toHaveBeenCalled();
    });

    it('no marca fueOverride ni audita si el trabajador ya está habilitado aunque forzarOverride sea true', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: true,
      });

      const dtoConOverrideInnecesario: AgregarMiembroDto = {
        ...dtoBase,
        forzarOverride: true,
        overrideMotivo: 'Motivo redundante porque ya está al 100%',
      };

      const resultado = await service.agregarMiembro(frenteId, dtoConOverrideInnecesario, actorOperaciones);

      expect(resultado.estadoAsignacion).toBe('CONFIRMADA');
      expect(txMock.frenteTrabajoMiembro.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          fueOverride: false,
          overridePor: null,
          overrideMotivo: null,
        }),
      });
      expect(txMock.auditoriaLog.create).not.toHaveBeenCalled();
    });
  });

  describe('S5 — Asignación forzada con override y registro de auditoría', () => {
    const dtoOverride: AgregarMiembroDto = {
      ...dtoBase,
      forzarOverride: true,
      overrideMotivo: 'Reemplazo de emergencia autorizado por Jefatura',
    };

    it.each([
      ['OPERACIONES', 'OPERACIONES'],
      ['GERENCIA', 'GERENCIA'],
      ['SUPER_ADMIN', 'SUPER_ADMIN'],
    ])('permite override y audita cuando el actor tiene rol %s', async (_, rol) => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: false,
      });

      txMock.frenteTrabajoMiembro.create.mockResolvedValue({
        id: miembroCreadoId,
        trabajadorId,
        fueOverride: true,
      });

      const actor: JwtPayload = { ...actorOperaciones, rol: rol as any };

      const resultado = await service.agregarMiembro(frenteId, dtoOverride, actor);

      expect(resultado).toEqual({
        id: miembroCreadoId,
        trabajadorId,
        estadoAsignacion: 'CONFIRMADA_CON_OVERRIDE',
        alerta: { ...sinAlertas, requiereOverride: true },
      });

      expect(prismaMock.withRlsContext).toHaveBeenCalledWith(actor, expect.any(Function));

      expect(txMock.frenteTrabajoMiembro.create).toHaveBeenCalledWith({
        data: {
          frenteTrabajoId: frenteId,
          trabajadorId,
          rolEnFrente: RolEnFrente.AYUDANTE,
          tipoAsignacion: TipoAsignacion.FIJO,
          fueOverride: true,
          overridePor: actor.usuarioId,
          overrideMotivo: 'Reemplazo de emergencia autorizado por Jefatura',
        },
      });

      expect(txMock.auditoriaLog.create).toHaveBeenCalledWith({
        data: {
          usuarioId: actor.usuarioId,
          accion: 'OVERRIDE_ASIGNACION',
          entidad: 'frente_trabajo_miembro',
          entidadId: miembroCreadoId,
          detalle: {
            trabajadorId,
            motivo: 'Reemplazo de emergencia autorizado por Jefatura',
          },
        },
      });
    });

    it.each([
      ['RRHH'],
      ['TRABAJADOR'],
      ['ANALISTA_SEGURIDAD'],
    ])('rechaza con ForbiddenException OVERRIDE_NO_AUTORIZADO si el rol no autorizado es %s', async (rol) => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: false,
      });

      const actorNoAutorizado: JwtPayload = { ...actorOperaciones, rol: rol as any };

      await expect(service.agregarMiembro(frenteId, dtoOverride, actorNoAutorizado)).rejects.toThrow(
        new ForbiddenException({
          error: {
            code: 'OVERRIDE_NO_AUTORIZADO',
            message: 'Tu rol no puede forzar asignaciones.',
          },
        }),
      );

      expect(prismaMock.withRlsContext).not.toHaveBeenCalled();
      expect(txMock.frenteTrabajoMiembro.create).not.toHaveBeenCalled();
      expect(txMock.auditoriaLog.create).not.toHaveBeenCalled();
    });
  });

  describe('S6 — Manejo de errores dentro de la transacción', () => {
    const dtoOverride: AgregarMiembroDto = {
      ...dtoBase,
      forzarOverride: true,
      overrideMotivo: 'Asignación excepcional',
    };

    it('propaga el error y aborta si la inserción en auditoriaLog falla', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: false,
      });

      txMock.frenteTrabajoMiembro.create.mockResolvedValue({
        id: miembroCreadoId,
        trabajadorId,
        fueOverride: true,
      });

      const errorAuditoria = new Error('Fallo de conexión en BD al escribir auditoría');
      txMock.auditoriaLog.create.mockRejectedValue(errorAuditoria);

      await expect(service.agregarMiembro(frenteId, dtoOverride, actorOperaciones)).rejects.toThrow(
        errorAuditoria,
      );

      expect(txMock.frenteTrabajoMiembro.create).toHaveBeenCalled();
      expect(txMock.auditoriaLog.create).toHaveBeenCalled();
    });

    it('no intenta auditar si la creación del miembro en frenteTrabajoMiembro falla', async () => {
      txMock.trabajadorEstadoContexto.findFirst.mockResolvedValue({
        id: 'ctx-1',
        trabajadorId,
        mineraId,
        es100Porciento: false,
      });

      const errorMiembro = new Error('Fallo al insertar miembro en BD');
      txMock.frenteTrabajoMiembro.create.mockRejectedValue(errorMiembro);

      await expect(service.agregarMiembro(frenteId, dtoOverride, actorOperaciones)).rejects.toThrow(
        errorMiembro,
      );

      expect(txMock.frenteTrabajoMiembro.create).toHaveBeenCalled();
      expect(txMock.auditoriaLog.create).not.toHaveBeenCalled();
    });
  });
});
