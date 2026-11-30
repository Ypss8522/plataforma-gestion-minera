import { Test, TestingModule } from '@nestjs/testing';
import { RolUsuario } from '@prisma/client';
import { CandidatoCargoController } from './candidato-cargo.controller';
import { MatrizCumplimientoService } from './matriz-cumplimiento.service';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../common/decorators/roles.decorator';

describe('CandidatoCargoController', () => {
  let controller: CandidatoCargoController;
  let service: any;

  const mockActor: JwtPayload = {
    usuarioId: 'u-ops',
    email: 'operaciones@empresa.com',
    rol: RolUsuario.OPERACIONES,
    empresaId: 'emp-1',
    trabajadorId: null,
  };

  beforeEach(async () => {
    service = {
      evaluarCandidatoCargo: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CandidatoCargoController],
      providers: [
        { provide: MatrizCumplimientoService, useValue: service },
      ],
    }).compile();

    controller = module.get<CandidatoCargoController>(CandidatoCargoController);
  });

  it('debe estar definido', () => {
    expect(controller).toBeDefined();
  });

  it('debe permitir roles OPERACIONES, GERENCIA, RRHH, SUPER_ADMIN y TRABAJADOR', () => {
    const reflector = new Reflector();
    const roles = reflector.get<RolUsuario[]>(ROLES_KEY, CandidatoCargoController.prototype.evaluarCandidato);

    expect(roles).toBeDefined();
    expect(roles).toEqual(
      expect.arrayContaining([
        RolUsuario.OPERACIONES,
        RolUsuario.GERENCIA,
        RolUsuario.RRHH,
        RolUsuario.SUPER_ADMIN,
        RolUsuario.TRABAJADOR,
      ]),
    );
  });

  it('debe delegar en matrizCumplimientoService.evaluarCandidatoCargo con los parámetros recibidos', async () => {
    const mockResultado = {
      cumple: true,
      porcentajeAvance: 100,
      trabajador: { id: 't-1' },
      minera: { id: 'm-1' },
      cargo: { id: 'c-1' },
      faltantes: [],
      requisitos: [],
    };
    service.evaluarCandidatoCargo.mockResolvedValue(mockResultado);

    const query = {
      trabajadorId: 't-1',
      mineraId: 'm-1',
      cargoId: 'c-1',
    };

    const res = await controller.evaluarCandidato(query, mockActor);

    expect(res).toBe(mockResultado);
    expect(service.evaluarCandidatoCargo).toHaveBeenCalledWith({
      trabajadorId: 't-1',
      mineraId: 'm-1',
      cargoId: 'c-1',
      actor: mockActor,
    });
  });
});
