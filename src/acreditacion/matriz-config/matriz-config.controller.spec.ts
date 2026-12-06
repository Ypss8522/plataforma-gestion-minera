import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { CategoriaDocumento, RolUsuario } from '@prisma/client';
import { RolesGuard } from '../../common/guards/roles.guard';
import { MatrizConfigController } from './matriz-config.controller';
import { MatrizConfigService } from './matriz-config.service';
import {
  ConfigurarTemaMineraDto,
  CrearDocumentoTipoDto,
  CrearMineraDto,
  ListarMatrizRequisitosQueryDto,
} from './matriz-config.dto';

describe('MatrizConfigController (SCRUM-24)', () => {
  let controller: MatrizConfigController;
  let guard: RolesGuard;
  let service: Record<string, jest.Mock>;

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  beforeEach(async () => {
    service = {
      listarMineras: jest.fn(),
      obtenerMinera: jest.fn(),
      crearMinera: jest.fn(),
      actualizarMinera: jest.fn(),
      configurarTemaMinera: jest.fn(),
      eliminarMinera: jest.fn(),
      listarCargos: jest.fn(),
      obtenerCargo: jest.fn(),
      crearCargo: jest.fn(),
      actualizarCargo: jest.fn(),
      eliminarCargo: jest.fn(),
      listarDocumentosTipo: jest.fn(),
      obtenerDocumentoTipo: jest.fn(),
      crearDocumentoTipo: jest.fn(),
      actualizarDocumentoTipo: jest.fn(),
      eliminarDocumentoTipo: jest.fn(),
      listarMatrizRequisitos: jest.fn(),
      obtenerHistorialMatriz: jest.fn(),
      publicarVersionMatriz: jest.fn(),
      actualizarRequisitoMatriz: jest.fn(),
      eliminarRequisitoMatriz: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MatrizConfigController],
      providers: [
        { provide: MatrizConfigService, useValue: service },
        RolesGuard,
        Reflector,
      ],
    }).compile();

    controller = module.get<MatrizConfigController>(MatrizConfigController);
    guard = module.get<RolesGuard>(RolesGuard);
  });

  function contextoConRol(handler: (...args: any[]) => unknown, rol: RolUsuario) {
    return {
      getHandler: () => handler,
      getClass: () => MatrizConfigController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { usuarioId: 'u-1', rol } }),
      }),
    } as any;
  }

  describe('Autorización con RolesGuard', () => {
    it('permite lectura a RRHH, GERENCIA, OPERACIONES y SUPER_ADMIN, y bloquea a TRABAJADOR', () => {
      for (const rol of [
        RolUsuario.RRHH,
        RolUsuario.GERENCIA,
        RolUsuario.OPERACIONES,
        RolUsuario.SUPER_ADMIN,
      ]) {
        expect(guard.canActivate(contextoConRol(MatrizConfigController.prototype.listarMineras, rol))).toBe(true);
        expect(guard.canActivate(contextoConRol(MatrizConfigController.prototype.listarMatrizRequisitos, rol))).toBe(true);
      }

      expect(() =>
        guard.canActivate(contextoConRol(MatrizConfigController.prototype.listarMineras, RolUsuario.TRABAJADOR)),
      ).toThrow(ForbiddenException);
    });

    it('restringe escritura y versionado a RRHH, GERENCIA y SUPER_ADMIN', () => {
      for (const handler of [
        MatrizConfigController.prototype.crearMinera,
        MatrizConfigController.prototype.configurarTemaMinera,
        MatrizConfigController.prototype.crearCargo,
        MatrizConfigController.prototype.crearDocumentoTipo,
        MatrizConfigController.prototype.publicarVersionMatriz,
      ]) {
        expect(guard.canActivate(contextoConRol(handler, RolUsuario.RRHH))).toBe(true);
        expect(guard.canActivate(contextoConRol(handler, RolUsuario.GERENCIA))).toBe(true);
        expect(guard.canActivate(contextoConRol(handler, RolUsuario.SUPER_ADMIN))).toBe(true);

        expect(() => guard.canActivate(contextoConRol(handler, RolUsuario.OPERACIONES))).toThrow(ForbiddenException);
        expect(() => guard.canActivate(contextoConRol(handler, RolUsuario.TRABAJADOR))).toThrow(ForbiddenException);
      }
    });
  });

  describe('Validación de DTOs con ValidationPipe', () => {
    it('rechaza colores hex inválidos en Minera y MineraTema', async () => {
      await expect(
        pipe.transform(
          { nombre: 'Antapacay', colorPrimario: 'azul' },
          { type: 'body', metatype: CrearMineraDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { colorHex: '#ZZZZZZ' },
          { type: 'body', metatype: ConfigurarTemaMineraDto },
        ),
      ).rejects.toThrow();
    });

    it('valida creación de DocumentoTipo y parsea soloVigentes en query', async () => {
      const docDto = await pipe.transform(
        { nombre: 'SCTR', categoria: CategoriaDocumento.MEDICO, requiereVencimiento: 'false' },
        { type: 'body', metatype: CrearDocumentoTipoDto },
      );
      expect(docDto.requiereVencimiento).toBe(false);

      const query = await pipe.transform(
        { soloVigentes: 'false' },
        { type: 'query', metatype: ListarMatrizRequisitosQueryDto },
      );
      expect(query.soloVigentes).toBe(false);
    });
  });

  describe('Delegación al servicio', () => {
    it('delega correctamente endpoints principales', async () => {
      service.listarMineras.mockResolvedValue([]);
      service.crearMinera.mockResolvedValue({ id: 'm-1' });
      service.publicarVersionMatriz.mockResolvedValue({ version: 2 });

      await controller.listarMineras();
      expect(service.listarMineras).toHaveBeenCalled();

      await controller.crearMinera({ nombre: 'Antapacay' });
      expect(service.crearMinera).toHaveBeenCalledWith({ nombre: 'Antapacay' });

      await controller.publicarVersionMatriz({
        mineraId: '11111111-1111-4111-8111-111111111111',
        cargoId: '22222222-2222-4222-8222-222222222222',
        requisitos: [],
      });
      expect(service.publicarVersionMatriz).toHaveBeenCalled();
    });
  });
});
