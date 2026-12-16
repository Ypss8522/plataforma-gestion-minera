import { VencimientosProgramacionService } from './vencimientos-programacion.service';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { OperacionesService } from './operaciones.service';
import { PrismaService } from '../prisma/prisma.service';
import { EstadoFrenteTrabajo, RolEnFrente, TipoAsignacion } from '@prisma/client';
import { CrearFrenteTrabajoDto } from './dto/crear-frente-trabajo.dto';
import { ActualizarFrenteTrabajoDto } from './dto/actualizar-frente-trabajo.dto';
import { ActualizarMiembroDto } from './dto/actualizar-miembro.dto';

const actorRls = { usuarioId: 'u-rls', email: 'rrhh@example.test', rol: 'OPERACIONES', empresaId: 'empresa-1', trabajadorId: null };

describe('OperacionesService - Frentes de Trabajo y Miembros (SCRUM-18)', () => {
  let service: OperacionesService;
  let prismaMock: any;

  const mineraId = '11111111-1111-4111-8111-111111111111';
  const frenteId = '22222222-2222-4222-8222-222222222222';
  const miembroId1 = '33333333-3333-4333-8333-333333333333';
  const miembroId2 = '44444444-4444-4444-8444-444444444444';
  const trabajadorId1 = '55555555-5555-4555-8555-555555555555';
  const trabajadorId2 = '66666666-6666-4666-8666-666666666666';

  const mockMinera = {
    id: mineraId,
    nombre: 'Minera Las Bambas',
  };

  const mockFrente = {
    id: frenteId,
    mineraId,
    nombre: 'Frente Tajo Norte',
    fechaInicio: new Date('2026-06-01T08:00:00.000Z'),
    fechaFin: new Date('2026-12-31T18:00:00.000Z'),
    estado: EstadoFrenteTrabajo.ACTIVO,
    minera: mockMinera,
    _count: { miembros: 2 },
  };

  beforeEach(() => {
    prismaMock = {
      withRlsContext: jest.fn((_actor, ejecutar) => ejecutar(prismaMock)),
      $executeRaw: jest.fn(),
      empresaMinera: { findMany: jest.fn().mockResolvedValue([{ empresaId: actorRls.empresaId }]) },
      minera: {
        findUnique: jest.fn().mockResolvedValue(mockMinera),
      },
      frenteTrabajo: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      frenteTrabajoMiembro: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    service = new OperacionesService(prismaMock as unknown as PrismaService, new VencimientosProgramacionService());
  });

  describe('CRUD de Frentes de Trabajo', () => {
    it('crearFrenteTrabajo crea un frente exitosamente con estado PLANIFICADO por defecto', async () => {
      const dto: CrearFrenteTrabajoDto = {
        mineraId,
        nombre: 'Nuevo Frente Subterráneo',
        fechaInicio: '2026-07-01T00:00:00.000Z',
      };

      const creadoMock = {
        id: frenteId,
        ...dto,
        fechaInicio: new Date(dto.fechaInicio),
        fechaFin: null,
        estado: EstadoFrenteTrabajo.PLANIFICADO,
        minera: mockMinera,
        _count: { miembros: 0 },
      };

      prismaMock.frenteTrabajo.create.mockResolvedValue(creadoMock);

      const res = await service.crearFrenteTrabajo(dto, actorRls);

      expect(prismaMock.minera.findUnique).toHaveBeenCalledWith({ where: { id: mineraId } });
      expect(prismaMock.frenteTrabajo.create).toHaveBeenCalled();
      expect(res.estado).toBe(EstadoFrenteTrabajo.PLANIFICADO);
    });

    it('crearFrenteTrabajo lanza NotFoundException si la minera no existe', async () => {
      prismaMock.minera.findUnique.mockResolvedValue(null);

      const dto: CrearFrenteTrabajoDto = {
        mineraId,
        nombre: 'Frente Invalido',
        fechaInicio: '2026-07-01T00:00:00.000Z',
      };

      await expect(service.crearFrenteTrabajo(dto, actorRls)).rejects.toThrow(NotFoundException);
    });

    it('crearFrenteTrabajo lanza ConflictException si fechaFin es menor a fechaInicio', async () => {
      const dto: CrearFrenteTrabajoDto = {
        mineraId,
        nombre: 'Frente Fechas Mal',
        fechaInicio: '2026-08-01T00:00:00.000Z',
        fechaFin: '2026-07-01T00:00:00.000Z',
      };

      await expect(service.crearFrenteTrabajo(dto, actorRls)).rejects.toThrow(ConflictException);
    });

    it('listarFrentesTrabajo retorna lista filtrando por estado o mineraId', async () => {
      prismaMock.frenteTrabajo.findMany.mockResolvedValue([mockFrente]);

      const res = await service.listarFrentesTrabajo({
        mineraId,
        estado: EstadoFrenteTrabajo.ACTIVO,
      }, actorRls);

      expect(prismaMock.frenteTrabajo.findMany).toHaveBeenCalledWith({
        where: {
          mineraId,
          estado: EstadoFrenteTrabajo.ACTIVO,
        },
        orderBy: { fechaInicio: 'desc' },
        include: {
          minera: { select: { id: true, nombre: true } },
          _count: { select: { miembros: true } },
        },
      });
      expect(res).toHaveLength(1);
    });

    it('obtenerFrenteTrabajo retorna el frente con sus miembros y trabajadores', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue({
        ...mockFrente,
        miembros: [],
      });

      const res = await service.obtenerFrenteTrabajo(frenteId, actorRls);
      expect(res.id).toBe(frenteId);
      expect(prismaMock.frenteTrabajo.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: frenteId } }),
      );
    });

    it('obtenerFrenteTrabajo lanza NotFoundException si no existe', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(null);

      await expect(service.obtenerFrenteTrabajo('id-inexistente', actorRls)).rejects.toThrow(NotFoundException);
    });

    it('actualizarFrenteTrabajo modifica datos y estado (ej. de ACTIVO a CERRADO)', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.frenteTrabajo.update.mockResolvedValue({
        ...mockFrente,
        estado: EstadoFrenteTrabajo.CERRADO,
      });

      const dto: ActualizarFrenteTrabajoDto = {
        estado: EstadoFrenteTrabajo.CERRADO,
      };

      const res = await service.actualizarFrenteTrabajo(frenteId, dto, actorRls);
      expect(res.estado).toBe(EstadoFrenteTrabajo.CERRADO);
      expect(prismaMock.frenteTrabajo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: frenteId },
          data: { estado: EstadoFrenteTrabajo.CERRADO },
        }),
      );
    });

    it('eliminarFrenteTrabajo lanza ConflictException si tiene miembros asignados', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente); // _count.miembros = 2

      await expect(service.eliminarFrenteTrabajo(frenteId, actorRls)).rejects.toThrow(ConflictException);
      expect(prismaMock.frenteTrabajo.delete).not.toHaveBeenCalled();
    });

    it('eliminarFrenteTrabajo elimina el frente si no tiene miembros asignados', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue({
        ...mockFrente,
        _count: { miembros: 0 },
      });
      prismaMock.frenteTrabajo.delete.mockResolvedValue(mockFrente);

      const res = await service.eliminarFrenteTrabajo(frenteId, actorRls);
      expect(res.success).toBe(true);
      expect(prismaMock.frenteTrabajo.delete).toHaveBeenCalledWith({ where: { id: frenteId } });
    });
  });

  describe('Gestión de Miembros y Regla de Un Solo Líder', () => {
    it('listarMiembrosFrente retorna la lista ordenada de miembros', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.frenteTrabajoMiembro.findMany.mockResolvedValue([
        { id: miembroId1, rolEnFrente: RolEnFrente.LIDER, tipoAsignacion: TipoAsignacion.FIJO },
      ]);

      const res = await service.listarMiembrosFrente(frenteId, actorRls);
      expect(res).toHaveLength(1);
      expect(prismaMock.frenteTrabajoMiembro.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { frenteTrabajoId: frenteId } }),
      );
    });

    it('actualizarMiembroFrente rechaza asignar como LIDER si ya existe otro líder en el frente', async () => {
      const miembroExistente = {
        id: miembroId2,
        frenteTrabajoId: frenteId,
        trabajadorId: trabajadorId2,
        rolEnFrente: RolEnFrente.AYUDANTE,
        tipoAsignacion: TipoAsignacion.FIJO,
      };

      prismaMock.frenteTrabajoMiembro.findFirst
        .mockResolvedValueOnce(miembroExistente) // busca el miembro actual
        .mockResolvedValueOnce({
          // busca si hay líder existente
          id: miembroId1,
          frenteTrabajoId: frenteId,
          trabajadorId: trabajadorId1,
          rolEnFrente: RolEnFrente.LIDER,
        });

      const dto: ActualizarMiembroDto = {
        rolEnFrente: RolEnFrente.LIDER,
      };

      await expect(
        service.actualizarMiembroFrente(frenteId, miembroId2, dto, actorRls),
      ).rejects.toThrow(ConflictException);
    });

    it('actualizarMiembroFrente permite cambiar tipoAsignacion a INTERMITENTE', async () => {
      const miembroExistente = {
        id: miembroId1,
        frenteTrabajoId: frenteId,
        trabajadorId: trabajadorId1,
        rolEnFrente: RolEnFrente.LIDER,
        tipoAsignacion: TipoAsignacion.FIJO,
      };

      prismaMock.frenteTrabajoMiembro.findFirst.mockResolvedValue(miembroExistente);
      prismaMock.frenteTrabajoMiembro.update.mockResolvedValue({
        ...miembroExistente,
        tipoAsignacion: TipoAsignacion.INTERMITENTE,
      });

      const dto: ActualizarMiembroDto = {
        tipoAsignacion: TipoAsignacion.INTERMITENTE,
      };

      const res = await service.actualizarMiembroFrente(frenteId, miembroId1, dto, actorRls);
      expect(res.tipoAsignacion).toBe(TipoAsignacion.INTERMITENTE);
    });

    it('removerMiembroFrente elimina al miembro del frente', async () => {
      prismaMock.frenteTrabajoMiembro.findFirst.mockResolvedValue({ id: miembroId1, frenteTrabajoId: frenteId });
      prismaMock.frenteTrabajoMiembro.delete.mockResolvedValue({ id: miembroId1 });

      const res = await service.removerMiembroFrente(frenteId, miembroId1, actorRls);
      expect(res.success).toBe(true);
      expect(prismaMock.frenteTrabajoMiembro.delete).toHaveBeenCalledWith({ where: { id: miembroId1 } });
    });
  });

  describe('Historial de Overrides', () => {
    it('obtenerHistorialOverrides devuelve los miembros que fueron asignados con override', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(mockFrente);
      prismaMock.frenteTrabajoMiembro.findMany.mockResolvedValue([
        {
          id: miembroId1,
          frenteTrabajoId: frenteId,
          trabajadorId: trabajadorId1,
          rolEnFrente: RolEnFrente.AYUDANTE,
          tipoAsignacion: TipoAsignacion.INTERMITENTE,
          fueOverride: true,
          overridePor: 'user-admin-1',
          overrideMotivo: 'Autorizado de urgencia por parada de planta',
          asignadoEn: new Date(),
          trabajador: {
            id: trabajadorId1,
            nombres: 'Carlos',
            apellidos: 'Mamani',
            tipoDocumento: 'DNI',
            numeroDocumento: '44556677',
            cargo: 'Soldador',
          },
        },
      ]);

      const res = await service.obtenerHistorialOverrides(frenteId, actorRls);
      expect(res.frenteTrabajoId).toBe(frenteId);
      expect(res.totalOverrides).toBe(1);
      expect(res.overrides[0].overrideMotivo).toBe('Autorizado de urgencia por parada de planta');
      expect(res.overrides[0].trabajador.nombres).toBe('Carlos');
    });

    it('obtenerHistorialOverrides lanza NotFoundException si el frente no existe', async () => {
      prismaMock.frenteTrabajo.findUnique.mockResolvedValue(null);

      await expect(service.obtenerHistorialOverrides('id-inexistente', actorRls)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
