import { VencimientosProgramacionService } from './vencimientos-programacion.service';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EstadoFrenteTrabajo, EstadoGeneralTrabajador, RolEnFrente } from '@prisma/client';
import { OperacionesService } from './operaciones.service';
import { PrismaService } from '../prisma/prisma.service';

const actorRls = { usuarioId: 'u-rls', email: 'rrhh@example.test', rol: 'RRHH', empresaId: null, trabajadorId: null };

describe('OperacionesService - Requerimientos y Reporte de Déficit (SCRUM-20)', () => {
  let service: OperacionesService;
  let prismaMock: any;

  const frenteId = '11111111-1111-4111-8111-111111111111';
  const mineraId = '22222222-2222-4222-8222-222222222222';
  const tagId = '33333333-3333-4333-8333-333333333333';
  const reqId = '44444444-4444-4444-8444-444444444444';

  const mockTag = { id: tagId, nombre: 'Mecánico', categoria: 'Operativo' };
  const mockFrente = { id: frenteId, mineraId, nombre: 'Frente Sur', estado: EstadoFrenteTrabajo.ACTIVO };

  beforeEach(() => {
    prismaMock = {
      withRlsContext: jest.fn((_actor, ejecutar) => ejecutar(prismaMock)),
      frenteTrabajo: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      tag: {
        findUnique: jest.fn(),
      },
      frenteTrabajoRequerimiento: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    service = new OperacionesService(prismaMock as unknown as PrismaService, new VencimientosProgramacionService());
  });

  describe('CRUD de requerimientos por rol/tag', () => {
    it('crearRequerimientoFrente crea requerimiento por tagId correctamente', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.tag.findUnique.mockResolvedValue(mockTag);
      prismaMock.frenteTrabajoRequerimiento.findFirst.mockResolvedValue(null);
      prismaMock.frenteTrabajoRequerimiento.create.mockResolvedValue({
        id: reqId,
        frenteTrabajoId: frenteId,
        tagId,
        rolEnFrente: null,
        cantidadRequerida: 3,
        tag: mockTag,
      });

      const res = await service.crearRequerimientoFrente(frenteId, {
        tagId,
        cantidadRequerida: 3,
      }, actorRls);

      expect(res.id).toBe(reqId);
      expect(res.cantidadRequerida).toBe(3);
      expect(prismaMock.frenteTrabajoRequerimiento.create).toHaveBeenCalledWith({
        data: {
          frenteTrabajoId: frenteId,
          tagId,
          rolEnFrente: null,
          cantidadRequerida: 3,
        },
        include: { tag: { select: { id: true, nombre: true, categoria: true } } },
      });
    });

    it('crearRequerimientoFrente lanza BadRequestException si no envía ni tagId ni rolEnFrente', async () => {
      await expect(
        service.crearRequerimientoFrente(frenteId, { cantidadRequerida: 2 }, actorRls),
      ).rejects.toThrow(BadRequestException);
    });

    it('crearRequerimientoFrente lanza NotFoundException si el tag no existe', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.tag.findUnique.mockResolvedValue(null);

      await expect(
        service.crearRequerimientoFrente(frenteId, { tagId, cantidadRequerida: 2 }, actorRls),
      ).rejects.toThrow(NotFoundException);
    });

    it('crearRequerimientoFrente lanza ConflictException si ya existe la misma combinación tagId y rolEnFrente', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.tag.findUnique.mockResolvedValue(mockTag);
      prismaMock.frenteTrabajoRequerimiento.findFirst.mockResolvedValue({ id: reqId });

      await expect(
        service.crearRequerimientoFrente(frenteId, { tagId, cantidadRequerida: 2 }, actorRls),
      ).rejects.toThrow(ConflictException);
    });

    it('listarRequerimientosFrente valida existencia del frente y devuelve requerimientos ordenados', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.frenteTrabajoRequerimiento.findMany.mockResolvedValue([{ id: reqId, tag: mockTag }]);

      const res = await service.listarRequerimientosFrente(frenteId, actorRls);
      expect(res).toHaveLength(1);
      expect(prismaMock.frenteTrabajoRequerimiento.findMany).toHaveBeenCalledWith({
        where: { frenteTrabajoId: frenteId },
        include: { tag: { select: { id: true, nombre: true, categoria: true } } },
        orderBy: { createdAt: 'asc' },
      });
    });

    it('actualizarRequerimientoFrente actualiza cantidadRequerida y rechaza si deja ambos criterios nulos', async () => {
      prismaMock.frenteTrabajoRequerimiento.findFirst.mockResolvedValue({
        id: reqId,
        frenteTrabajoId: frenteId,
        tagId,
        rolEnFrente: null,
        cantidadRequerida: 3,
      });
      prismaMock.frenteTrabajoRequerimiento.update.mockResolvedValue({
        id: reqId,
        frenteTrabajoId: frenteId,
        tagId,
        rolEnFrente: null,
        cantidadRequerida: 5,
        tag: mockTag,
      });

      const res = await service.actualizarRequerimientoFrente(frenteId, reqId, {
        cantidadRequerida: 5,
      }, actorRls);
      expect(res.cantidadRequerida).toBe(5);

      await expect(
        service.actualizarRequerimientoFrente(frenteId, reqId, { tagId: null, rolEnFrente: null }, actorRls),
      ).rejects.toThrow(BadRequestException);
    });

    it('eliminarRequerimientoFrente elimina un requerimiento existente y falla con NotFound si no existe', async () => {
      prismaMock.frenteTrabajoRequerimiento.findFirst.mockResolvedValueOnce(null);
      await expect(service.eliminarRequerimientoFrente(frenteId, reqId, actorRls)).rejects.toThrow(
        NotFoundException,
      );

      prismaMock.frenteTrabajoRequerimiento.findFirst.mockResolvedValueOnce({ id: reqId });
      prismaMock.frenteTrabajoRequerimiento.delete.mockResolvedValue({ id: reqId });
      const res = await service.eliminarRequerimientoFrente(frenteId, reqId, actorRls);
      expect(res.success).toBe(true);
    });
  });

  describe('Reportes de déficit', () => {
    const frenteCompletoMock = {
      id: frenteId,
      mineraId,
      nombre: 'Frente Tajo Norte',
      estado: EstadoFrenteTrabajo.ACTIVO,
      minera: { id: mineraId, nombre: 'Las Bambas' },
      requerimientos: [
        {
          id: reqId,
          tagId,
          tag: mockTag,
          rolEnFrente: RolEnFrente.AYUDANTE,
          cantidadRequerida: 3,
        },
      ],
      miembros: [
        {
          id: 'm1',
          rolEnFrente: RolEnFrente.AYUDANTE,
          trabajador: {
            id: 't1',
            estadoGeneral: EstadoGeneralTrabajador.ACTIVO,
            tags: [{ tagId, tag: mockTag }],
            estadosContexto: [{ mineraId, es100Porciento: true, cargo: { nombre: 'Mecánico' } }],
          },
        },
        {
          id: 'm2',
          rolEnFrente: RolEnFrente.AYUDANTE,
          trabajador: {
            id: 't2',
            estadoGeneral: EstadoGeneralTrabajador.ACTIVO,
            tags: [{ tagId, tag: mockTag }],
            estadosContexto: [{ mineraId, es100Porciento: false, cargo: { nombre: 'Mecánico' } }],
          },
        },
      ],
    };

    it('obtenerReporteDeficitFrente cuenta solo al 100% por defecto', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(frenteCompletoMock);

      const res = await service.obtenerReporteDeficitFrente(frenteId, undefined, actorRls);

      expect(res.soloAl100Porciento).toBe(true);
      expect(res.resumen.totalRequerido).toBe(3);
      expect(res.resumen.totalAsignado).toBe(1);
      expect(res.resumen.totalDeficit).toBe(2);
    });

    it('obtenerReporteDeficitFrente permite soloAl100 = false', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(frenteCompletoMock);

      const res = await service.obtenerReporteDeficitFrente(frenteId, { soloAl100: false }, actorRls);

      expect(res.soloAl100Porciento).toBe(false);
      expect(res.resumen.totalAsignado).toBe(2);
      expect(res.resumen.totalDeficit).toBe(1);
    });

    it('obtenerReporteDeficitFrente lanza NotFoundException si el frente no existe', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(null);

      await expect(service.obtenerReporteDeficitFrente(frenteId, undefined, actorRls)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('obtenerReporteDeficitFrentes filtra por mineraId/estado y agrega globalmente', async () => {
      prismaMock.frenteTrabajo.findMany.mockResolvedValue([frenteCompletoMock]);

      const res = await service.obtenerReporteDeficitFrentes({
        mineraId,
        estado: EstadoFrenteTrabajo.ACTIVO,
      }, actorRls);

      expect(prismaMock.frenteTrabajo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { mineraId, estado: EstadoFrenteTrabajo.ACTIVO },
        }),
      );
      expect(res.resumenGlobal).toEqual({
        totalFrentes: 1,
        frentesConDeficit: 1,
        totalRequerido: 3,
        totalAsignado: 1,
        totalDeficit: 2,
      });
    });
  });
});
