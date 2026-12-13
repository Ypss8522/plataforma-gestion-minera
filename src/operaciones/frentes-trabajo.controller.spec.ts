import { Test, TestingModule } from '@nestjs/testing';
import { OperacionesController } from './operaciones.controller';
import { OperacionesService } from './operaciones.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { EstadoFrenteTrabajo, RolEnFrente, TipoAsignacion } from '@prisma/client';
import { CrearFrenteTrabajoDto } from './dto/crear-frente-trabajo.dto';
import { ActualizarFrenteTrabajoDto } from './dto/actualizar-frente-trabajo.dto';
import { ActualizarMiembroDto } from './dto/actualizar-miembro.dto';
import { JwtPayload } from '../common/decorators/current-user.decorator';

const actorRls = { usuarioId: 'u-rls', email: 'rrhh@example.test', rol: 'RRHH', empresaId: null, trabajadorId: null };

describe('OperacionesController - Frentes de Trabajo (SCRUM-18)', () => {
  let controller: OperacionesController;
  let service: jest.Mocked<OperacionesService>;

  const mockService = {
    crearFrenteTrabajo: jest.fn(),
    listarFrentesTrabajo: jest.fn(),
    obtenerFrenteTrabajo: jest.fn(),
    actualizarFrenteTrabajo: jest.fn(),
    eliminarFrenteTrabajo: jest.fn(),
    listarMiembrosFrente: jest.fn(),
    agregarMiembro: jest.fn(),
    actualizarMiembroFrente: jest.fn(),
    removerMiembroFrente: jest.fn(),
    obtenerHistorialOverrides: jest.fn(),
    buscarPorCompetencia: jest.fn(),
  };

  const actor: JwtPayload = {
    usuarioId: 'user-uuid',
    email: 'operaciones@minera.pe',
    rol: 'OPERACIONES',
    empresaId: 'emp-uuid',
    trabajadorId: null,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OperacionesController],
      providers: [
        {
          provide: OperacionesService,
          useValue: mockService,
        },
      ],
    })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<OperacionesController>(OperacionesController);
    service = module.get(OperacionesService);
  });

  it('debe crear un frente de trabajo delegando al servicio', async () => {
    const dto: CrearFrenteTrabajoDto = {
      mineraId: '11111111-1111-4111-8111-111111111111',
      nombre: 'Frente Mina Sur',
      fechaInicio: '2026-06-01T00:00:00.000Z',
    };
    mockService.crearFrenteTrabajo.mockResolvedValue({ id: 'frente-1', ...dto });

    const res = await controller.crearFrenteTrabajo(dto, actorRls);
    expect(res.id).toBe('frente-1');
    expect(service.crearFrenteTrabajo).toHaveBeenCalledWith(dto, actorRls);
  });

  it('debe listar frentes de trabajo con filtros', async () => {
    const filtros = { estado: EstadoFrenteTrabajo.ACTIVO };
    mockService.listarFrentesTrabajo.mockResolvedValue([{ id: 'frente-1', estado: EstadoFrenteTrabajo.ACTIVO }]);

    const res = await controller.listarFrentesTrabajo(filtros, actorRls);
    expect(res).toHaveLength(1);
    expect(service.listarFrentesTrabajo).toHaveBeenCalledWith(filtros, actorRls);
  });

  it('debe obtener un frente de trabajo por ID', async () => {
    mockService.obtenerFrenteTrabajo.mockResolvedValue({ id: 'frente-1' });

    const res = await controller.obtenerFrenteTrabajo('frente-1', actorRls);
    expect(res.id).toBe('frente-1');
    expect(service.obtenerFrenteTrabajo).toHaveBeenCalledWith('frente-1', actorRls);
  });

  it('debe actualizar un frente de trabajo', async () => {
    const dto: ActualizarFrenteTrabajoDto = { nombre: 'Frente Actualizado' };
    mockService.actualizarFrenteTrabajo.mockResolvedValue({ id: 'frente-1', nombre: 'Frente Actualizado' });

    const res = await controller.actualizarFrenteTrabajo('frente-1', dto, actorRls);
    expect(res.nombre).toBe('Frente Actualizado');
    expect(service.actualizarFrenteTrabajo).toHaveBeenCalledWith('frente-1', dto, actorRls);
  });

  it('debe eliminar un frente de trabajo', async () => {
    mockService.eliminarFrenteTrabajo.mockResolvedValue({ success: true, message: 'ok' });

    const res = await controller.eliminarFrenteTrabajo('frente-1', actorRls);
    expect(res.success).toBe(true);
    expect(service.eliminarFrenteTrabajo).toHaveBeenCalledWith('frente-1', actorRls);
  });

  it('debe listar miembros de un frente', async () => {
    mockService.listarMiembrosFrente.mockResolvedValue([{ id: 'm-1' }]);

    const res = await controller.listarMiembrosFrente('frente-1', actorRls);
    expect(res).toHaveLength(1);
    expect(service.listarMiembrosFrente).toHaveBeenCalledWith('frente-1', actorRls);
  });

  it('debe agregar miembro delegando al servicio con actor', async () => {
    const dto = {
      trabajadorId: 't-1',
      rolEnFrente: RolEnFrente.AYUDANTE,
      tipoAsignacion: TipoAsignacion.FIJO,
    };
    mockService.agregarMiembro.mockResolvedValue({ id: 'm-1', estadoAsignacion: 'CONFIRMADA' });

    const res = await controller.agregarMiembro('frente-1', dto, actor);
    expect(res.id).toBe('m-1');
    expect(service.agregarMiembro).toHaveBeenCalledWith('frente-1', dto, actor);
  });

  it('debe actualizar miembro en frente', async () => {
    const dto: ActualizarMiembroDto = { tipoAsignacion: TipoAsignacion.INTERMITENTE };
    mockService.actualizarMiembroFrente.mockResolvedValue({ id: 'm-1', tipoAsignacion: TipoAsignacion.INTERMITENTE });

    const res = await controller.actualizarMiembro('frente-1', 'm-1', dto, actorRls);
    expect(res.tipoAsignacion).toBe(TipoAsignacion.INTERMITENTE);
    expect(service.actualizarMiembroFrente).toHaveBeenCalledWith('frente-1', 'm-1', dto, actorRls);
  });

  it('debe remover miembro de un frente', async () => {
    mockService.removerMiembroFrente.mockResolvedValue({ success: true });

    const res = await controller.removerMiembro('frente-1', 'm-1', actorRls);
    expect(res.success).toBe(true);
    expect(service.removerMiembroFrente).toHaveBeenCalledWith('frente-1', 'm-1', actorRls);
  });

  it('debe obtener historial de overrides de un frente', async () => {
    mockService.obtenerHistorialOverrides.mockResolvedValue({ frenteTrabajoId: 'frente-1', totalOverrides: 0, overrides: [] });

    const res = await controller.obtenerHistorialOverrides('frente-1', actorRls);
    expect(res.frenteTrabajoId).toBe('frente-1');
    expect(service.obtenerHistorialOverrides).toHaveBeenCalledWith('frente-1', actorRls);
  });
});
