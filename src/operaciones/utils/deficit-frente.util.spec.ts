import { EstadoFrenteTrabajo, EstadoGeneralTrabajador, RolEnFrente } from '@prisma/client';
import {
  calcularReporteDeficitFrente,
  calcularReporteDeficitFrentes,
  estaTrabajadorAl100ParaRequerimiento,
  FrenteDeficitEntrada,
} from './deficit-frente.util';

describe('deficit-frente.util (SCRUM-20)', () => {
  const mineraId = 'minera-1';
  const otraMineraId = 'minera-2';
  const tagMecanico = { id: 'tag-mec', nombre: 'Mecánico', categoria: 'Operativo' };
  const tagElectricista = { id: 'tag-elec', nombre: 'Electricista', categoria: 'Operativo' };
  const tagSupervisor = { id: 'tag-sup', nombre: 'Supervisor', categoria: 'Operativo' };

  const crearTrabajador = (params: {
    id: string;
    tagIds: string[];
    estadoGeneral?: EstadoGeneralTrabajador;
    contextos?: Array<{ mineraId: string; es100Porciento: boolean; cargoNombre?: string }>;
  }) => ({
    id: params.id,
    estadoGeneral: params.estadoGeneral ?? EstadoGeneralTrabajador.ACTIVO,
    tags: params.tagIds.map((tagId) => ({
      tagId,
      tag: { id: tagId, nombre: tagId },
    })),
    estadosContexto: (params.contextos ?? []).map((c) => ({
      mineraId: c.mineraId,
      es100Porciento: c.es100Porciento,
      cargo: c.cargoNombre ? { nombre: c.cargoNombre } : null,
    })),
  });

  describe('estaTrabajadorAl100ParaRequerimiento', () => {
    it('retorna true si está ACTIVO y tiene contexto al 100% en la minera', () => {
      const trabajador = crearTrabajador({
        id: 't1',
        tagIds: [tagMecanico.id],
        contextos: [{ mineraId, es100Porciento: true }],
      });

      expect(estaTrabajadorAl100ParaRequerimiento(trabajador, mineraId, 'Mecánico')).toBe(true);
    });

    it('retorna false si está INACTIVO o BLOQUEADO_TRANSPORTE aunque tenga contexto al 100%', () => {
      const inactivo = crearTrabajador({
        id: 't1',
        tagIds: [tagMecanico.id],
        estadoGeneral: EstadoGeneralTrabajador.INACTIVO,
        contextos: [{ mineraId, es100Porciento: true }],
      });
      const bloqueado = crearTrabajador({
        id: 't2',
        tagIds: [tagMecanico.id],
        estadoGeneral: EstadoGeneralTrabajador.BLOQUEADO_TRANSPORTE,
        contextos: [{ mineraId, es100Porciento: true }],
      });

      expect(estaTrabajadorAl100ParaRequerimiento(inactivo, mineraId, 'Mecánico')).toBe(false);
      expect(estaTrabajadorAl100ParaRequerimiento(bloqueado, mineraId, 'Mecánico')).toBe(false);
    });

    it('retorna false si solo tiene 100% en otra minera', () => {
      const trabajador = crearTrabajador({
        id: 't1',
        tagIds: [tagMecanico.id],
        contextos: [{ mineraId: otraMineraId, es100Porciento: true }],
      });

      expect(estaTrabajadorAl100ParaRequerimiento(trabajador, mineraId, 'Mecánico')).toBe(false);
    });

    it('evalúa el cargo específico si el tag coincide con un cargo registrado en estadosContexto', () => {
      const trabajador = crearTrabajador({
        id: 't1',
        tagIds: [tagMecanico.id, tagElectricista.id],
        contextos: [
          { mineraId, es100Porciento: true, cargoNombre: 'Mecánico' },
          { mineraId, es100Porciento: false, cargoNombre: 'Electricista' },
        ],
      });

      expect(estaTrabajadorAl100ParaRequerimiento(trabajador, mineraId, 'Mecánico')).toBe(true);
      expect(estaTrabajadorAl100ParaRequerimiento(trabajador, mineraId, 'Electricista')).toBe(false);
    });
  });

  describe('calcularReporteDeficitFrente', () => {
    const frenteBase: FrenteDeficitEntrada = {
      id: 'frente-1',
      mineraId,
      nombre: 'Frente Tajo Norte',
      estado: EstadoFrenteTrabajo.ACTIVO,
      minera: { id: mineraId, nombre: 'Las Bambas' },
      requerimientos: [
        {
          id: 'req-lider',
          tagId: tagSupervisor.id,
          tag: tagSupervisor,
          rolEnFrente: RolEnFrente.LIDER,
          cantidadRequerida: 1,
        },
        {
          id: 'req-mec',
          tagId: tagMecanico.id,
          tag: tagMecanico,
          rolEnFrente: null,
          cantidadRequerida: 3,
        },
        {
          id: 'req-ayudante',
          tagId: null,
          tag: null,
          rolEnFrente: RolEnFrente.AYUDANTE,
          cantidadRequerida: 4,
        },
      ],
      miembros: [
        // 1 Líder Supervisor al 100% -> cumple req-lider
        {
          id: 'm1',
          rolEnFrente: RolEnFrente.LIDER,
          trabajador: crearTrabajador({
            id: 't1',
            tagIds: [tagSupervisor.id],
            contextos: [{ mineraId, es100Porciento: true }],
          }),
        },
        // 1 Ayudante Mecánico al 100% -> cumple req-mec y req-ayudante
        {
          id: 'm2',
          rolEnFrente: RolEnFrente.AYUDANTE,
          trabajador: crearTrabajador({
            id: 't2',
            tagIds: [tagMecanico.id],
            contextos: [{ mineraId, es100Porciento: true }],
          }),
        },
        // 1 Ayudante Mecánico asignado por override (NO al 100%)
        {
          id: 'm3',
          rolEnFrente: RolEnFrente.AYUDANTE,
          trabajador: crearTrabajador({
            id: 't3',
            tagIds: [tagMecanico.id],
            contextos: [{ mineraId, es100Porciento: false }],
          }),
        },
        // 1 Ayudante Electricista al 100% -> cumple req-ayudante pero no req-mec
        {
          id: 'm4',
          rolEnFrente: RolEnFrente.AYUDANTE,
          trabajador: crearTrabajador({
            id: 't4',
            tagIds: [tagElectricista.id],
            contextos: [{ mineraId, es100Porciento: true }],
          }),
        },
        // 1 Ayudante Mecánico dado de baja INACTIVO -> nunca cuenta
        {
          id: 'm5',
          rolEnFrente: RolEnFrente.AYUDANTE,
          trabajador: crearTrabajador({
            id: 't5',
            tagIds: [tagMecanico.id],
            estadoGeneral: EstadoGeneralTrabajador.INACTIVO,
            contextos: [{ mineraId, es100Porciento: true }],
          }),
        },
      ],
    };

    it('cuenta solo personal al 100% por defecto y calcula requerido, asignado y déficit', () => {
      const reporte = calcularReporteDeficitFrente(frenteBase);

      expect(reporte.soloAl100Porciento).toBe(true);
      expect(reporte.detallePorRequerimiento).toEqual([
        {
          requerimientoId: 'req-lider',
          tag: tagSupervisor,
          rolEnFrente: RolEnFrente.LIDER,
          requerido: 1,
          asignado: 1,
          asignadoTotal: 1,
          asignadoAl100: 1,
          asignadoNo100: 0,
          deficit: 0,
          excedente: 0,
          cumplido: true,
        },
        {
          requerimientoId: 'req-mec',
          tag: tagMecanico,
          rolEnFrente: null,
          requerido: 3,
          asignado: 1, // m2 al 100%, m3 no está al 100%, m5 INACTIVO
          asignadoTotal: 2,
          asignadoAl100: 1,
          asignadoNo100: 1,
          deficit: 2,
          excedente: 0,
          cumplido: false,
        },
        {
          requerimientoId: 'req-ayudante',
          tag: null,
          rolEnFrente: RolEnFrente.AYUDANTE,
          requerido: 4,
          asignado: 2, // m2 + m4 al 100%, m3 no está al 100%
          asignadoTotal: 3,
          asignadoAl100: 2,
          asignadoNo100: 1,
          deficit: 2,
          excedente: 0,
          cumplido: false,
        },
      ]);

      expect(reporte.resumen).toEqual({
        totalRequerido: 8,
        totalAsignado: 4,
        totalAsignadoTotal: 6,
        totalAl100: 4,
        totalNoHabilitados: 2,
        totalDeficit: 4,
        coberturaPorcentaje: 50,
        tieneDeficit: true,
      });
    });

    it('incluye personal no habilitado al 100% cuando soloAl100 es false', () => {
      const reporte = calcularReporteDeficitFrente(frenteBase, false);

      expect(reporte.soloAl100Porciento).toBe(false);
      const reqMec = reporte.detallePorRequerimiento.find((r) => r.requerimientoId === 'req-mec')!;
      expect(reqMec.asignado).toBe(2);
      expect(reqMec.asignadoAl100).toBe(1);
      expect(reqMec.asignadoNo100).toBe(1);
      expect(reqMec.deficit).toBe(1);

      expect(reporte.resumen.totalAsignado).toBe(6);
      expect(reporte.resumen.totalDeficit).toBe(2);
    });

    it('no permite que el excedente de un rol oculte el déficit de otro rol', () => {
      const frenteConExcedente: FrenteDeficitEntrada = {
        id: 'frente-2',
        mineraId,
        nombre: 'Frente Con Excedente',
        estado: EstadoFrenteTrabajo.PLANIFICADO,
        minera: { id: mineraId, nombre: 'Las Bambas' },
        requerimientos: [
          {
            id: 'req-mec',
            tagId: tagMecanico.id,
            tag: tagMecanico,
            rolEnFrente: null,
            cantidadRequerida: 1,
          },
          {
            id: 'req-elec',
            tagId: tagElectricista.id,
            tag: tagElectricista,
            rolEnFrente: null,
            cantidadRequerida: 2,
          },
        ],
        miembros: [
          {
            id: 'm1',
            rolEnFrente: RolEnFrente.AYUDANTE,
            trabajador: crearTrabajador({
              id: 't1',
              tagIds: [tagMecanico.id],
              contextos: [{ mineraId, es100Porciento: true }],
            }),
          },
          {
            id: 'm2',
            rolEnFrente: RolEnFrente.AYUDANTE,
            trabajador: crearTrabajador({
              id: 't2',
              tagIds: [tagMecanico.id],
              contextos: [{ mineraId, es100Porciento: true }],
            }),
          },
          {
            id: 'm3',
            rolEnFrente: RolEnFrente.AYUDANTE,
            trabajador: crearTrabajador({
              id: 't3',
              tagIds: [tagMecanico.id],
              contextos: [{ mineraId, es100Porciento: true }],
            }),
          },
        ],
      };

      const reporte = calcularReporteDeficitFrente(frenteConExcedente);
      expect(reporte.detallePorRequerimiento[0].excedente).toBe(2);
      expect(reporte.detallePorRequerimiento[0].deficit).toBe(0);
      expect(reporte.detallePorRequerimiento[1].deficit).toBe(2);
      expect(reporte.resumen.totalDeficit).toBe(2);
      expect(reporte.resumen.coberturaPorcentaje).toBe(33.3);
      expect(reporte.resumen.tieneDeficit).toBe(true);
    });

    it('consolida correctamente múltiples frentes en calcularReporteDeficitFrentes', () => {
      const frenteSinDeficit: FrenteDeficitEntrada = {
        id: 'frente-ok',
        mineraId,
        nombre: 'Frente Completo',
        estado: EstadoFrenteTrabajo.ACTIVO,
        minera: { id: mineraId, nombre: 'Las Bambas' },
        requerimientos: [],
        miembros: [],
      };

      const global = calcularReporteDeficitFrentes([frenteBase, frenteSinDeficit], {
        mineraId,
        estado: EstadoFrenteTrabajo.ACTIVO,
      });

      expect(global.criterio).toEqual({
        mineraId,
        estado: EstadoFrenteTrabajo.ACTIVO,
        soloAl100Porciento: true,
      });
      expect(global.resumenGlobal).toEqual({
        totalFrentes: 2,
        frentesConDeficit: 1,
        totalRequerido: 8,
        totalAsignado: 4,
        totalDeficit: 4,
      });
      expect(global.frentes).toHaveLength(2);
    });
  });
});
