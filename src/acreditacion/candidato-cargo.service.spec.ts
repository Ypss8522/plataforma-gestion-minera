import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { EstadoSemaforo, RolUsuario } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MatrizCumplimientoService } from './matriz-cumplimiento.service';
import { JwtPayload } from '../common/decorators/current-user.decorator';

describe('SCRUM-15 — Evaluador Candidato-Cargo (MatrizCumplimientoService)', () => {
  let service: MatrizCumplimientoService;
  let prisma: any;

  const mockActorOperaciones: JwtPayload = {
    usuarioId: 'u-ops',
    email: 'operaciones@empresa.com',
    rol: RolUsuario.OPERACIONES,
    empresaId: 'emp-1',
    trabajadorId: null,
  };

  const fechaRef = new Date('2026-11-29T12:00:00Z');
  const en60dias = new Date('2027-01-28T12:00:00Z');
  const en15dias = new Date('2026-12-14T12:00:00Z'); // Ventana de alerta (<= 30 días)
  const vencidoAyer = new Date('2026-11-28T12:00:00Z');

  // Tipos de documentos según seed
  const docTipoDni = { id: 'dt-dni', nombre: 'DNI', categoria: 'IDENTIDAD', requiereVencimiento: false, ventanaAlertaDias: 30 };
  const docTipoLicencia = { id: 'dt-licencia', nombre: 'Licencia de Conducir Clase A-III', categoria: 'LICENCIA', requiereVencimiento: true, ventanaAlertaDias: 45 };
  const docTipoAntecedentes = { id: 'dt-antecedentes', nombre: 'Antecedentes Penales y Policiales', categoria: 'ANTECEDENTE', requiereVencimiento: true, ventanaAlertaDias: 30 };
  const docTipoMedico = { id: 'dt-medico', nombre: 'Examen Médico Ocupacional', categoria: 'MEDICO', requiereVencimiento: true, ventanaAlertaDias: 30 };

  // Mineras y cargo según seed
  const mineraAntapacay = { id: 'min-antapacay', nombre: 'Antapacay' };
  const mineraLasBambas = { id: 'min-lasbambas', nombre: 'Las Bambas' };
  const cargoTransportista = { id: 'cargo-transportista', nombre: 'Transportista' };

  // Matriz de Antapacay (2 requisitos obligatorios: DNI y Licencia)
  const matrizAntapacay = [
    { id: 'req-ant-1', mineraId: mineraAntapacay.id, cargoId: cargoTransportista.id, documentoTipoId: docTipoDni.id, obligatorio: true, version: 1, documentoTipo: docTipoDni },
    { id: 'req-ant-2', mineraId: mineraAntapacay.id, cargoId: cargoTransportista.id, documentoTipoId: docTipoLicencia.id, obligatorio: true, version: 1, documentoTipo: docTipoLicencia },
  ];

  // Matriz de Las Bambas (4 requisitos obligatorios: DNI, Antecedentes, Médico, Licencia)
  const matrizLasBambas = [
    { id: 'req-lb-1', mineraId: mineraLasBambas.id, cargoId: cargoTransportista.id, documentoTipoId: docTipoDni.id, obligatorio: true, version: 1, documentoTipo: docTipoDni },
    { id: 'req-lb-2', mineraId: mineraLasBambas.id, cargoId: cargoTransportista.id, documentoTipoId: docTipoAntecedentes.id, obligatorio: true, version: 1, documentoTipo: docTipoAntecedentes },
    { id: 'req-lb-3', mineraId: mineraLasBambas.id, cargoId: cargoTransportista.id, documentoTipoId: docTipoMedico.id, obligatorio: true, version: 1, documentoTipo: docTipoMedico },
    { id: 'req-lb-4', mineraId: mineraLasBambas.id, cargoId: cargoTransportista.id, documentoTipoId: docTipoLicencia.id, obligatorio: true, version: 1, documentoTipo: docTipoLicencia },
  ];

  beforeEach(async () => {
    prisma = {
      withRlsContext: jest.fn((_actor, ejecutar) => ejecutar(prisma)),
      trabajador: { findUnique: jest.fn() },
      minera: { findUnique: jest.fn() },
      cargo: { findUnique: jest.fn() },
      matrizRequisito: { findMany: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MatrizCumplimientoService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<MatrizCumplimientoService>(MatrizCumplimientoService);
  });

  describe('Casos de Antapacay (2 requisitos: DNI y Licencia)', () => {
    beforeEach(() => {
      prisma.minera.findUnique.mockResolvedValue(mineraAntapacay);
      prisma.cargo.findUnique.mockResolvedValue(cargoTransportista);
      prisma.matrizRequisito.findMany.mockResolvedValue(matrizAntapacay);
    });

    it('Caso 1: Candidato cumple al 100% para Antapacay (DNI y Licencia vigentes)', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-1',
        dni: '45678901',
        nombres: 'Marco',
        apellidos: 'Flores',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'doc-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'doc-2', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2025-01-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-1',
        mineraId: mineraAntapacay.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      expect(res.cumple).toBe(true);
      expect(res.porcentajeAvance).toBe(100);
      expect(res.totalRequisitos).toBe(2);
      expect(res.requisitosCumplidos).toBe(2);
      expect(res.faltantes).toHaveLength(0);
      expect(res.trabajador.dni).toBe('45678901');
      expect(res.minera.nombre).toBe('Antapacay');
    });

    it('Caso 2: Candidato NO cumple para Antapacay porque le falta la Licencia', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-1',
        dni: '45678901',
        nombres: 'Marco',
        apellidos: 'Flores',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'doc-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-1',
        mineraId: mineraAntapacay.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      expect(res.cumple).toBe(false);
      expect(res.porcentajeAvance).toBe(50);
      expect(res.totalRequisitos).toBe(2);
      expect(res.requisitosCumplidos).toBe(1);
      expect(res.faltantes).toHaveLength(1);
      expect(res.faltantes[0]).toEqual(
        expect.objectContaining({
          documentoTipoId: docTipoLicencia.id,
          motivo: 'FALTANTE',
          estado: 'FALTANTE',
        }),
      );
    });

    it('Caso 3: Candidato NO cumple para Antapacay porque la Licencia está en alerta de vencimiento (AMARILLO)', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-1',
        dni: '45678901',
        nombres: 'Marco',
        apellidos: 'Flores',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'doc-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'doc-2', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2025-01-01'), fechaVencimiento: en15dias, estadoSemaforo: EstadoSemaforo.AMARILLO, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-1',
        mineraId: mineraAntapacay.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      expect(res.cumple).toBe(false);
      expect(res.porcentajeAvance).toBe(50);
      expect(res.faltantes).toHaveLength(1);
      expect(res.faltantes[0]).toEqual(
        expect.objectContaining({
          documentoTipoId: docTipoLicencia.id,
          motivo: 'EN_ALERTA',
          estado: 'AMARILLO',
        }),
      );
    });

    it('Caso 4: Candidato NO cumple para Antapacay porque la Licencia está vencida (ROJO)', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-1',
        dni: '45678901',
        nombres: 'Marco',
        apellidos: 'Flores',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'doc-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'doc-2', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2024-01-01'), fechaVencimiento: vencidoAyer, estadoSemaforo: EstadoSemaforo.ROJO, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-1',
        mineraId: mineraAntapacay.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      expect(res.cumple).toBe(false);
      expect(res.porcentajeAvance).toBe(50);
      expect(res.faltantes).toHaveLength(1);
      expect(res.faltantes[0]).toEqual(
        expect.objectContaining({
          documentoTipoId: docTipoLicencia.id,
          motivo: 'VENCIDO',
          estado: 'ROJO',
        }),
      );
    });
  });

  describe('Casos de Las Bambas (4 requisitos: DNI, Antecedentes, Médico y Licencia)', () => {
    beforeEach(() => {
      prisma.minera.findUnique.mockResolvedValue(mineraLasBambas);
      prisma.cargo.findUnique.mockResolvedValue(cargoTransportista);
      prisma.matrizRequisito.findMany.mockResolvedValue(matrizLasBambas);
    });

    it('Caso 5: Candidato cumple al 100% para Las Bambas (los 4 requisitos vigentes en VERDE)', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-2',
        dni: '98765432',
        nombres: 'Lucía',
        apellidos: 'Condori',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'd-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'd-2', documentoTipoId: docTipoAntecedentes.id, fechaEmision: new Date('2026-06-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoAntecedentes },
          { id: 'd-3', documentoTipoId: docTipoMedico.id, fechaEmision: new Date('2026-06-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoMedico },
          { id: 'd-4', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2025-01-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-2',
        mineraId: mineraLasBambas.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      expect(res.cumple).toBe(true);
      expect(res.porcentajeAvance).toBe(100);
      expect(res.totalRequisitos).toBe(4);
      expect(res.requisitosCumplidos).toBe(4);
      expect(res.faltantes).toHaveLength(0);
      expect(res.minera.nombre).toBe('Las Bambas');
    });

    it('Caso 6: Candidato con habilitación de Antapacay (2/2) postula a Las Bambas (requiere 4)', async () => {
      // Tiene DNI y Licencia (100% para Antapacay), pero Las Bambas exige además Antecedentes y Médico
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-1',
        dni: '45678901',
        nombres: 'Marco',
        apellidos: 'Flores',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'doc-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'doc-2', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2025-01-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-1',
        mineraId: mineraLasBambas.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      // 2 de 4 cumplidos = 50%
      expect(res.cumple).toBe(false);
      expect(res.porcentajeAvance).toBe(50);
      expect(res.totalRequisitos).toBe(4);
      expect(res.requisitosCumplidos).toBe(2);
      expect(res.faltantes).toHaveLength(2);
      expect(res.faltantes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ documentoTipoId: docTipoAntecedentes.id, motivo: 'FALTANTE' }),
          expect.objectContaining({ documentoTipoId: docTipoMedico.id, motivo: 'FALTANTE' }),
        ]),
      );
    });

    it('Caso 7: Candidato tiene 3 de 4 requisitos en Las Bambas (falta Examen Médico)', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-2',
        dni: '98765432',
        nombres: 'Lucía',
        apellidos: 'Condori',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'd-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'd-2', documentoTipoId: docTipoAntecedentes.id, fechaEmision: new Date('2026-06-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoAntecedentes },
          { id: 'd-4', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2025-01-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-2',
        mineraId: mineraLasBambas.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      // 3 de 4 = 75%
      expect(res.cumple).toBe(false);
      expect(res.porcentajeAvance).toBe(75);
      expect(res.requisitosCumplidos).toBe(3);
      expect(res.faltantes).toHaveLength(1);
      expect(res.faltantes[0].documentoTipoId).toBe(docTipoMedico.id);
      expect(res.faltantes[0].motivo).toBe('FALTANTE');
    });

    it('Caso 8: Candidato en Las Bambas tiene 4 documentos pero uno vencido (ROJO) y uno por vencer (AMARILLO)', async () => {
      prisma.trabajador.findUnique.mockResolvedValue({
        id: 'trab-2',
        dni: '98765432',
        nombres: 'Lucía',
        apellidos: 'Condori',
        estadoGeneral: 'ACTIVO',
        documentos: [
          { id: 'd-1', documentoTipoId: docTipoDni.id, fechaEmision: new Date('2020-01-01'), fechaVencimiento: null, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoDni },
          { id: 'd-2', documentoTipoId: docTipoAntecedentes.id, fechaEmision: new Date('2026-01-01'), fechaVencimiento: vencidoAyer, estadoSemaforo: EstadoSemaforo.ROJO, documentoTipo: docTipoAntecedentes },
          { id: 'd-3', documentoTipoId: docTipoMedico.id, fechaEmision: new Date('2026-01-01'), fechaVencimiento: en15dias, estadoSemaforo: EstadoSemaforo.AMARILLO, documentoTipo: docTipoMedico },
          { id: 'd-4', documentoTipoId: docTipoLicencia.id, fechaEmision: new Date('2025-01-01'), fechaVencimiento: en60dias, estadoSemaforo: EstadoSemaforo.VERDE, documentoTipo: docTipoLicencia },
        ],
        estadosContexto: [],
      });

      const res = await service.evaluarCandidatoCargo({
        trabajadorId: 'trab-2',
        mineraId: mineraLasBambas.id,
        cargoId: cargoTransportista.id,
        actor: mockActorOperaciones,
        fechaReferencia: fechaRef,
      });

      // Solo DNI y Licencia en VERDE -> 2 de 4 = 50%
      expect(res.cumple).toBe(false);
      expect(res.porcentajeAvance).toBe(50);
      expect(res.requisitosCumplidos).toBe(2);
      expect(res.faltantes).toHaveLength(2);
      expect(res.faltantes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ documentoTipoId: docTipoAntecedentes.id, motivo: 'VENCIDO', estado: 'ROJO' }),
          expect.objectContaining({ documentoTipoId: docTipoMedico.id, motivo: 'EN_ALERTA', estado: 'AMARILLO' }),
        ]),
      );
    });
  });

  describe('Validaciones y Aislamiento de Seguridad', () => {
    it('lanza NotFoundException si la minera o el trabajador no existen', async () => {
      prisma.trabajador.findUnique.mockResolvedValue(null);

      await expect(
        service.evaluarCandidatoCargo({
          trabajadorId: 'trab-inexistente',
          mineraId: mineraAntapacay.id,
          cargoId: cargoTransportista.id,
          actor: mockActorOperaciones,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('bloquea a un TRABAJADOR que intenta evaluar a otro candidato (RN-08)', async () => {
      const mockActorTrabajador: JwtPayload = {
        usuarioId: 'u-trab',
        email: 'trab@empresa.com',
        rol: RolUsuario.TRABAJADOR,
        empresaId: 'emp-1',
        trabajadorId: 'trab-propio',
      };

      await expect(
        service.evaluarCandidatoCargo({
          trabajadorId: 'trab-otro',
          mineraId: mineraAntapacay.id,
          cargoId: cargoTransportista.id,
          actor: mockActorTrabajador,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
