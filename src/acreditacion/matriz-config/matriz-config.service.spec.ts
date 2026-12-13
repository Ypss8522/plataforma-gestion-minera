import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CategoriaDocumento } from '@prisma/client';
import { MatrizConfigService } from './matriz-config.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RecalculoEstadoService } from '../services/recalculo-estado.service';

const actorRls = { usuarioId: 'u-rls', email: 'rrhh@example.test', rol: 'RRHH', empresaId: null, trabajadorId: null };

describe('MatrizConfigService (SCRUM-24)', () => {
  let service: MatrizConfigService;
  let prismaMock: any;
  let txMock: any;
  let recalculoMock: { recalcularPorMatriz: jest.Mock };

  const mineraId = '11111111-1111-4111-8111-111111111111';
  const cargoId = '22222222-2222-4222-8222-222222222222';
  const docTipo1 = '33333333-3333-4333-8333-333333333333';
  const docTipo2 = '44444444-4444-4444-8444-444444444444';

  beforeEach(() => {
    txMock = {
      mineraTema: { deleteMany: jest.fn() },
      minera: { delete: jest.fn() },
      matrizRequisito: {
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
      },
    };

    prismaMock = {
      withRlsContext: jest.fn((_actor, ejecutar) => ejecutar(prismaMock)),
      minera: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      mineraTema: {
        upsert: jest.fn(),
      },
      cargo: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      documentoTipo: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      matrizRequisito: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(txMock)),
    };

    recalculoMock = {
      recalcularPorMatriz: jest.fn().mockResolvedValue({ trabajadoresRecalculados: 4 }),
    };

    service = new MatrizConfigService(
      prismaMock as unknown as PrismaService,
      recalculoMock as unknown as RecalculoEstadoService,
    );
  });

  describe('Mineras y tema configurable', () => {
    it('crea minera con colores y tema inicial', async () => {
      prismaMock.minera.findUnique.mockResolvedValue(null);
      prismaMock.minera.create.mockResolvedValue({
        id: mineraId,
        nombre: 'Antapacay',
        colorPrimario: '#0033A0',
        colorSecundario: '#FFC72C',
        tema: { id: 't-1', colorHex: '#0033A0', modo: 'claro' },
      });

      const res = await service.crearMinera({
        nombre: 'Antapacay',
        colorPrimario: '#0033A0',
        colorSecundario: '#FFC72C',
        tema: { colorHex: '#0033A0', modo: 'claro' },
      });

      expect(res.nombre).toBe('Antapacay');
      expect(res.tema?.colorHex).toBe('#0033A0');
    });

    it('rechaza minera duplicada con ConflictException', async () => {
      prismaMock.minera.findUnique.mockResolvedValue({ id: mineraId, nombre: 'Antapacay' });

      await expect(service.crearMinera({ nombre: 'Antapacay' })).rejects.toThrow(ConflictException);
    });

    it('configurarTemaMinera realiza upsert del tema de la minera', async () => {
      prismaMock.minera.findUnique.mockResolvedValue({ id: mineraId, nombre: 'Las Bambas' });
      prismaMock.mineraTema.upsert.mockResolvedValue({
        id: 'tema-1',
        mineraId,
        colorHex: '#E8720C',
        tipografia: 'Inter',
        modo: 'oscuro',
      });

      const res = await service.configurarTemaMinera(mineraId, {
        colorHex: '#E8720C',
        tipografia: 'Inter',
        modo: 'oscuro',
      });

      expect(res.colorHex).toBe('#E8720C');
      expect(res.modo).toBe('oscuro');
    });

    it('eliminarMinera lanza ConflictException si tiene referencias', async () => {
      prismaMock.minera.findUnique.mockResolvedValue({
        id: mineraId,
        _count: { empresas: 1, matrizRequisitos: 0, frentesTrabajo: 0, convoyes: 0, estadosContexto: 0 },
      });

      await expect(service.eliminarMinera(mineraId, actorRls)).rejects.toThrow(ConflictException);
    });
  });

  describe('Cargos y Tipos de Documento', () => {
    it('crea, actualiza y bloquea borrado de cargo en uso', async () => {
      prismaMock.cargo.findUnique.mockResolvedValueOnce(null);
      prismaMock.cargo.create.mockResolvedValue({ id: cargoId, nombre: 'Transportista' });

      const creado = await service.crearCargo({ nombre: 'Transportista' });
      expect(creado.nombre).toBe('Transportista');

      prismaMock.cargo.findUnique.mockResolvedValueOnce({
        id: cargoId,
        _count: { matrizRequisitos: 2, estadosContexto: 0 },
      });
      await expect(service.eliminarCargo(cargoId, actorRls)).rejects.toThrow(ConflictException);
    });

    it('crea tipo de documento y bloquea borrado si ya tiene documentos o matrices', async () => {
      prismaMock.documentoTipo.create.mockResolvedValue({
        id: docTipo1,
        nombre: 'EMO',
        categoria: CategoriaDocumento.MEDICO,
        ventanaAlertaDias: 30,
        requiereVencimiento: true,
      });

      const creado = await service.crearDocumentoTipo({
        nombre: 'EMO',
        categoria: CategoriaDocumento.MEDICO,
      });
      expect(creado.categoria).toBe(CategoriaDocumento.MEDICO);

      prismaMock.documentoTipo.findUnique.mockResolvedValue({
        id: docTipo1,
        _count: { matrizRequisitos: 0, documentos: 3 },
      });
      await expect(service.eliminarDocumentoTipo(docTipo1, actorRls)).rejects.toThrow(ConflictException);
    });
  });

  describe('Versionado de Matriz de Requisitos y Recálculo', () => {
    it('publicarVersionMatriz cierra versión anterior, crea versión N+1 y recalcula estados', async () => {
      prismaMock.minera.findUnique.mockResolvedValue({ id: mineraId, nombre: 'Antapacay' });
      prismaMock.cargo.findUnique.mockResolvedValue({ id: cargoId, nombre: 'Transportista' });
      prismaMock.documentoTipo.findMany.mockResolvedValue([{ id: docTipo1 }, { id: docTipo2 }]);

      txMock.matrizRequisito.findFirst.mockResolvedValue({ version: 1 });
      txMock.matrizRequisito.create
        .mockResolvedValueOnce({ id: 'mr-v2-1', version: 2, documentoTipoId: docTipo1, obligatorio: true })
        .mockResolvedValueOnce({ id: 'mr-v2-2', version: 2, documentoTipoId: docTipo2, obligatorio: false });

      const res = await service.publicarVersionMatriz({
        mineraId,
        cargoId,
        requisitos: [
          { documentoTipoId: docTipo1, obligatorio: true },
          { documentoTipoId: docTipo2, obligatorio: false },
        ],
      });

      expect(txMock.matrizRequisito.updateMany).toHaveBeenCalledWith({
        where: { mineraId, cargoId, vigenteHasta: null },
        data: { vigenteHasta: expect.any(Date) },
      });
      expect(txMock.matrizRequisito.create).toHaveBeenCalledTimes(2);
      expect(res.version).toBe(2);
      expect(res.totalRequisitos).toBe(2);
      expect(recalculoMock.recalcularPorMatriz).toHaveBeenCalledWith(
        mineraId,
        cargoId,
        expect.any(Date),
      );
      expect(res.recalculo).toEqual({ trabajadoresRecalculados: 4 });
    });

    it('rechaza documentoTipoId duplicados en una misma versión', async () => {
      await expect(
        service.publicarVersionMatriz({
          mineraId,
          cargoId,
          requisitos: [
            { documentoTipoId: docTipo1, obligatorio: true },
            { documentoTipoId: docTipo1, obligatorio: false },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si algún documentoTipoId no existe', async () => {
      prismaMock.minera.findUnique.mockResolvedValue({ id: mineraId });
      prismaMock.cargo.findUnique.mockResolvedValue({ id: cargoId });
      prismaMock.documentoTipo.findMany.mockResolvedValue([{ id: docTipo1 }]); // falta docTipo2

      await expect(
        service.publicarVersionMatriz({
          mineraId,
          cargoId,
          requisitos: [
            { documentoTipoId: docTipo1, obligatorio: true },
            { documentoTipoId: docTipo2, obligatorio: true },
          ],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('actualizarRequisitoMatriz crea nueva versión sin alterar la versión histórica', async () => {
      prismaMock.matrizRequisito.findUnique.mockResolvedValue({
        id: 'mr-v1-1',
        mineraId,
        cargoId,
        documentoTipoId: docTipo1,
        obligatorio: true,
        version: 1,
      });
      prismaMock.matrizRequisito.findMany.mockResolvedValue([
        { id: 'mr-v1-1', mineraId, cargoId, documentoTipoId: docTipo1, obligatorio: true, version: 1 },
        { id: 'mr-v1-2', mineraId, cargoId, documentoTipoId: docTipo2, obligatorio: true, version: 1 },
      ]);
      txMock.matrizRequisito.findFirst.mockResolvedValue({ version: 1 });
      txMock.matrizRequisito.create
        .mockResolvedValueOnce({ id: 'mr-v2-1', version: 2, obligatorio: false })
        .mockResolvedValueOnce({ id: 'mr-v2-2', version: 2, obligatorio: true });

      const res = await service.actualizarRequisitoMatriz('mr-v1-1', { obligatorio: false });

      expect(res.version).toBe(2);
      expect(recalculoMock.recalcularPorMatriz).toHaveBeenCalledWith(
        mineraId,
        cargoId,
        expect.any(Date),
      );
    });

    it('eliminarRequisitoMatriz crea nueva versión excluyendo el requisito eliminado', async () => {
      prismaMock.matrizRequisito.findUnique.mockResolvedValue({
        id: 'mr-v1-2',
        mineraId,
        cargoId,
        documentoTipoId: docTipo2,
        version: 1,
      });
      prismaMock.matrizRequisito.findMany.mockResolvedValue([
        { id: 'mr-v1-1', mineraId, cargoId, documentoTipoId: docTipo1, obligatorio: true, version: 1 },
        { id: 'mr-v1-2', mineraId, cargoId, documentoTipoId: docTipo2, obligatorio: true, version: 1 },
      ]);
      txMock.matrizRequisito.findFirst.mockResolvedValue({ version: 1 });
      txMock.matrizRequisito.create.mockResolvedValueOnce({
        id: 'mr-v2-1',
        documentoTipoId: docTipo1,
        version: 2,
      });

      const res = await service.eliminarRequisitoMatriz('mr-v1-2');

      expect(res.version).toBe(2);
      expect(res.totalRequisitos).toBe(1);
      expect(recalculoMock.recalcularPorMatriz).toHaveBeenCalled();
    });

    it('listarMatrizRequisitos conserva solo la versión vigente más reciente por defecto', async () => {
      prismaMock.matrizRequisito.findMany.mockResolvedValue([
        { id: 'v2', mineraId, cargoId, version: 2 },
        { id: 'v1', mineraId, cargoId, version: 1 },
      ]);

      const vigentes = await service.listarMatrizRequisitos({ mineraId, cargoId });
      expect(vigentes).toHaveLength(1);
      expect(vigentes[0].id).toBe('v2');
    });

    it('obtenerHistorialMatriz agrupa todas las versiones ordenadas', async () => {
      prismaMock.minera.findUnique.mockResolvedValue({ id: mineraId });
      prismaMock.cargo.findUnique.mockResolvedValue({ id: cargoId });
      prismaMock.matrizRequisito.findMany.mockResolvedValue([
        { id: 'v2-1', version: 2, vigenteDesde: new Date('2026-12-05'), vigenteHasta: null },
        { id: 'v1-1', version: 1, vigenteDesde: new Date('2026-10-01'), vigenteHasta: new Date('2026-12-05') },
      ]);

      const historial = await service.obtenerHistorialMatriz({ mineraId, cargoId });
      expect(historial.totalVersiones).toBe(2);
      expect(historial.versiones[0].version).toBe(2);
      expect(historial.versiones[0].activa).toBe(true);
      expect(historial.versiones[1].version).toBe(1);
      expect(historial.versiones[1].activa).toBe(false);
    });
  });
});
