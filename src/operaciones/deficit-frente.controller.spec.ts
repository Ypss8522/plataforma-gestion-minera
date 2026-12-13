import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { EstadoFrenteTrabajo, RolEnFrente, RolUsuario } from '@prisma/client';
import { OperacionesController } from './operaciones.controller';
import { OperacionesService } from './operaciones.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { CrearRequerimientoFrenteDto } from './dto/crear-requerimiento-frente.dto';
import {
  ReporteDeficitFrentesQueryDto,
  ReporteDeficitQueryDto,
} from './dto/reporte-deficit-query.dto';

const actorRls = { usuarioId: 'u-rls', email: 'rrhh@example.test', rol: 'RRHH', empresaId: null, trabajadorId: null };

describe('OperacionesController - Requerimientos y Reporte de Déficit (SCRUM-20)', () => {
  let controller: OperacionesController;
  let guard: RolesGuard;
  let service: Record<string, jest.Mock>;

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  beforeEach(async () => {
    service = {
      listarRequerimientosFrente: jest.fn(),
      crearRequerimientoFrente: jest.fn(),
      actualizarRequerimientoFrente: jest.fn(),
      eliminarRequerimientoFrente: jest.fn(),
      obtenerReporteDeficitFrente: jest.fn(),
      obtenerReporteDeficitFrentes: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [OperacionesController],
      providers: [
        { provide: OperacionesService, useValue: service },
        RolesGuard,
        Reflector,
      ],
    }).compile();

    controller = module.get<OperacionesController>(OperacionesController);
    guard = module.get<RolesGuard>(RolesGuard);
  });

  function contextoConRol(handler: (...args: any[]) => unknown, rol: RolUsuario) {
    return {
      getHandler: () => handler,
      getClass: () => OperacionesController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { usuarioId: 'u-1', rol } }),
      }),
    } as any;
  }

  describe('Autorización con RolesGuard', () => {
    it('permite consultar reportes a OPERACIONES, GERENCIA, RRHH y SUPER_ADMIN, y bloquea a TRABAJADOR', () => {
      for (const rol of [
        RolUsuario.OPERACIONES,
        RolUsuario.GERENCIA,
        RolUsuario.RRHH,
        RolUsuario.SUPER_ADMIN,
      ]) {
        expect(
          guard.canActivate(contextoConRol(OperacionesController.prototype.obtenerReporteDeficitFrentes, rol)),
        ).toBe(true);
        expect(
          guard.canActivate(contextoConRol(OperacionesController.prototype.obtenerReporteDeficitFrente, rol)),
        ).toBe(true);
      }

      expect(() =>
        guard.canActivate(
          contextoConRol(OperacionesController.prototype.obtenerReporteDeficitFrentes, RolUsuario.TRABAJADOR),
        ),
      ).toThrow(ForbiddenException);
    });

    it('restringe definición/edición/eliminación de requerimientos a OPERACIONES, GERENCIA y SUPER_ADMIN', () => {
      for (const handler of [
        OperacionesController.prototype.crearRequerimientoFrente,
        OperacionesController.prototype.actualizarRequerimientoFrente,
        OperacionesController.prototype.eliminarRequerimientoFrente,
      ]) {
        expect(guard.canActivate(contextoConRol(handler, RolUsuario.OPERACIONES))).toBe(true);
        expect(guard.canActivate(contextoConRol(handler, RolUsuario.GERENCIA))).toBe(true);
        expect(guard.canActivate(contextoConRol(handler, RolUsuario.SUPER_ADMIN))).toBe(true);
        expect(() => guard.canActivate(contextoConRol(handler, RolUsuario.RRHH))).toThrow(
          ForbiddenException,
        );
        expect(() => guard.canActivate(contextoConRol(handler, RolUsuario.TRABAJADOR))).toThrow(
          ForbiddenException,
        );
      }
    });
  });

  describe('Validación de DTOs con ValidationPipe', () => {
    it('establece soloAl100 = true por defecto y convierte "false" a false', async () => {
      const porDefecto = await pipe.transform(
        {},
        { type: 'query', metatype: ReporteDeficitQueryDto },
      );
      expect(porDefecto.soloAl100).toBe(true);

      const conFalse = await pipe.transform(
        { soloAl100: 'false', estado: EstadoFrenteTrabajo.ACTIVO },
        { type: 'query', metatype: ReporteDeficitFrentesQueryDto },
      );
      expect(conFalse.soloAl100).toBe(false);
      expect(conFalse.estado).toBe(EstadoFrenteTrabajo.ACTIVO);
    });

    it('rechaza cantidadRequerida menor a 1', async () => {
      await expect(
        pipe.transform(
          { rolEnFrente: RolEnFrente.LIDER, cantidadRequerida: 0 },
          { type: 'body', metatype: CrearRequerimientoFrenteDto },
        ),
      ).rejects.toThrow();
    });
  });

  describe('Delegación al servicio', () => {
    it('delega CRUD de requerimientos y reportes de déficit correctamente', async () => {
      service.listarRequerimientosFrente.mockResolvedValue([]);
      service.crearRequerimientoFrente.mockResolvedValue({ id: 'req-1' });
      service.actualizarRequerimientoFrente.mockResolvedValue({ id: 'req-1', cantidadRequerida: 4 });
      service.eliminarRequerimientoFrente.mockResolvedValue({ success: true });
      service.obtenerReporteDeficitFrente.mockResolvedValue({ frenteTrabajoId: 'f-1' });
      service.obtenerReporteDeficitFrentes.mockResolvedValue({ frentes: [] });

      await controller.listarRequerimientosFrente('f-1', actorRls);
      expect(service.listarRequerimientosFrente).toHaveBeenCalledWith('f-1', actorRls);

      const crearDto: CrearRequerimientoFrenteDto = {
        rolEnFrente: RolEnFrente.LIDER,
        cantidadRequerida: 1,
      };
      await controller.crearRequerimientoFrente('f-1', crearDto, actorRls);
      expect(service.crearRequerimientoFrente).toHaveBeenCalledWith('f-1', crearDto, actorRls);

      await controller.actualizarRequerimientoFrente('f-1', 'req-1', { cantidadRequerida: 4 }, actorRls);
      expect(service.actualizarRequerimientoFrente).toHaveBeenCalledWith('f-1', 'req-1', {
        cantidadRequerida: 4,
      }, actorRls);

      await controller.eliminarRequerimientoFrente('f-1', 'req-1', actorRls);
      expect(service.eliminarRequerimientoFrente).toHaveBeenCalledWith('f-1', 'req-1', actorRls);

      await controller.obtenerReporteDeficitFrente('f-1', { soloAl100: true }, actorRls);
      expect(service.obtenerReporteDeficitFrente).toHaveBeenCalledWith('f-1', { soloAl100: true }, actorRls);

      await controller.obtenerReporteDeficitFrentes({ soloAl100: false }, actorRls);
      expect(service.obtenerReporteDeficitFrentes).toHaveBeenCalledWith({ soloAl100: false }, actorRls);
    });
  });
});
