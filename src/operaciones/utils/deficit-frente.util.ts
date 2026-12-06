import { EstadoFrenteTrabajo, EstadoGeneralTrabajador, RolEnFrente } from '@prisma/client';

export interface TagMinimo {
  id: string;
  nombre: string;
  categoria?: string | null;
}

export interface ContextoTrabajadorEntrada {
  mineraId: string;
  es100Porciento: boolean;
  cargo?: { nombre: string } | null;
}

export interface MiembroFrenteDeficitEntrada {
  id: string;
  rolEnFrente: RolEnFrente;
  trabajador: {
    id: string;
    estadoGeneral: EstadoGeneralTrabajador | string;
    tags: Array<{
      tagId: string;
      tag?: TagMinimo | null;
    }>;
    estadosContexto: ContextoTrabajadorEntrada[];
  };
}

export interface RequerimientoFrenteEntrada {
  id: string;
  tagId: string | null;
  rolEnFrente: RolEnFrente | null;
  cantidadRequerida: number;
  tag?: TagMinimo | null;
}

export interface FrenteDeficitEntrada {
  id: string;
  mineraId: string;
  nombre: string;
  estado: EstadoFrenteTrabajo | string;
  minera: { id: string; nombre: string };
  requerimientos: RequerimientoFrenteEntrada[];
  miembros: MiembroFrenteDeficitEntrada[];
}

export interface DetalleRequerimientoDeficit {
  requerimientoId: string;
  tag: { id: string; nombre: string; categoria: string | null } | null;
  rolEnFrente: RolEnFrente | null;
  requerido: number;
  asignado: number;
  asignadoTotal: number;
  asignadoAl100: number;
  asignadoNo100: number;
  deficit: number;
  excedente: number;
  cumplido: boolean;
}

export interface ReporteDeficitFrente {
  frenteTrabajoId: string;
  nombre: string;
  estado: EstadoFrenteTrabajo | string;
  minera: { id: string; nombre: string };
  soloAl100Porciento: boolean;
  resumen: {
    totalRequerido: number;
    totalAsignado: number;
    totalAsignadoTotal: number;
    totalAl100: number;
    totalNoHabilitados: number;
    totalDeficit: number;
    coberturaPorcentaje: number;
    tieneDeficit: boolean;
  };
  detallePorRequerimiento: DetalleRequerimientoDeficit[];
}

export interface ReporteDeficitFrentesGlobal {
  criterio: {
    mineraId: string | null;
    estado: EstadoFrenteTrabajo | string | null;
    soloAl100Porciento: boolean;
  };
  resumenGlobal: {
    totalFrentes: number;
    frentesConDeficit: number;
    totalRequerido: number;
    totalAsignado: number;
    totalDeficit: number;
  };
  frentes: ReporteDeficitFrente[];
}

/**
 * Determina si un trabajador cumple al 100% en la minera del frente para un requerimiento dado.
 * Si el requerimiento especifica un tag que coincide con un cargo registrado en sus contextos,
 * evalúa la habilitación de ese cargo; en caso contrario verifica si tiene algún contexto al 100% en la minera.
 */
export function estaTrabajadorAl100ParaRequerimiento(
  trabajador: MiembroFrenteDeficitEntrada['trabajador'],
  mineraId: string,
  tagNombre?: string | null,
): boolean {
  if (trabajador.estadoGeneral !== EstadoGeneralTrabajador.ACTIVO) {
    return false;
  }

  const contextosMinera = (trabajador.estadosContexto ?? []).filter((c) => c.mineraId === mineraId);
  if (contextosMinera.length === 0) {
    return false;
  }

  if (tagNombre) {
    const tagNormalizado = tagNombre.trim().toLowerCase();
    const contextosCargo = contextosMinera.filter(
      (c) => c.cargo?.nombre && c.cargo.nombre.trim().toLowerCase() === tagNormalizado,
    );
    if (contextosCargo.length > 0) {
      return contextosCargo.every((c) => c.es100Porciento === true);
    }
  }

  return contextosMinera.some((c) => c.es100Porciento === true);
}

/**
 * Calcula el reporte de déficit por requerimiento (rol/tag) para un frente de trabajo.
 * Por defecto (`soloAl100 = true`), únicamente contabiliza personal habilitado al 100%.
 */
export function calcularReporteDeficitFrente(
  frente: FrenteDeficitEntrada,
  soloAl100 = true,
): ReporteDeficitFrente {
  const detallePorRequerimiento: DetalleRequerimientoDeficit[] = frente.requerimientos.map((req) => {
    const miembrosCoincidentes = frente.miembros.filter((miembro) => {
      if (miembro.trabajador.estadoGeneral === EstadoGeneralTrabajador.INACTIVO) {
        return false;
      }

      const coincideRol = req.rolEnFrente == null || miembro.rolEnFrente === req.rolEnFrente;
      if (!coincideRol) {
        return false;
      }

      if (req.tagId == null) {
        return true;
      }

      return (miembro.trabajador.tags ?? []).some(
        (tt) => tt.tagId === req.tagId || tt.tag?.id === req.tagId,
      );
    });

    const asignadoTotal = miembrosCoincidentes.length;
    const asignadoAl100 = miembrosCoincidentes.filter((m) =>
      estaTrabajadorAl100ParaRequerimiento(m.trabajador, frente.mineraId, req.tag?.nombre),
    ).length;
    const asignadoNo100 = asignadoTotal - asignadoAl100;
    const asignado = soloAl100 ? asignadoAl100 : asignadoTotal;
    const deficit = Math.max(req.cantidadRequerida - asignado, 0);
    const excedente = Math.max(asignado - req.cantidadRequerida, 0);

    return {
      requerimientoId: req.id,
      tag: req.tag
        ? { id: req.tag.id, nombre: req.tag.nombre, categoria: req.tag.categoria ?? null }
        : null,
      rolEnFrente: req.rolEnFrente,
      requerido: req.cantidadRequerida,
      asignado,
      asignadoTotal,
      asignadoAl100,
      asignadoNo100,
      deficit,
      excedente,
      cumplido: deficit === 0,
    };
  });

  const totalRequerido = detallePorRequerimiento.reduce((acc, item) => acc + item.requerido, 0);
  const totalAsignado = detallePorRequerimiento.reduce((acc, item) => acc + item.asignado, 0);
  const totalAsignadoTotal = detallePorRequerimiento.reduce((acc, item) => acc + item.asignadoTotal, 0);
  const totalAl100 = detallePorRequerimiento.reduce((acc, item) => acc + item.asignadoAl100, 0);
  const totalNoHabilitados = detallePorRequerimiento.reduce((acc, item) => acc + item.asignadoNo100, 0);
  const totalDeficit = detallePorRequerimiento.reduce((acc, item) => acc + item.deficit, 0);

  const coberturaPorcentaje =
    totalRequerido > 0
      ? Number((((totalRequerido - totalDeficit) / totalRequerido) * 100).toFixed(1))
      : 100;

  return {
    frenteTrabajoId: frente.id,
    nombre: frente.nombre,
    estado: frente.estado,
    minera: frente.minera,
    soloAl100Porciento: soloAl100,
    resumen: {
      totalRequerido,
      totalAsignado,
      totalAsignadoTotal,
      totalAl100,
      totalNoHabilitados,
      totalDeficit,
      coberturaPorcentaje,
      tieneDeficit: totalDeficit > 0,
    },
    detallePorRequerimiento,
  };
}

/**
 * Consolida el reporte de déficit por frente para múltiples frentes de trabajo.
 */
export function calcularReporteDeficitFrentes(
  frentes: FrenteDeficitEntrada[],
  filtros: { mineraId?: string; estado?: EstadoFrenteTrabajo | string; soloAl100?: boolean } = {},
): ReporteDeficitFrentesGlobal {
  const soloAl100 = filtros.soloAl100 ?? true;
  const reportes = frentes.map((f) => calcularReporteDeficitFrente(f, soloAl100));

  return {
    criterio: {
      mineraId: filtros.mineraId ?? null,
      estado: filtros.estado ?? null,
      soloAl100Porciento: soloAl100,
    },
    resumenGlobal: {
      totalFrentes: reportes.length,
      frentesConDeficit: reportes.filter((r) => r.resumen.tieneDeficit).length,
      totalRequerido: reportes.reduce((acc, r) => acc + r.resumen.totalRequerido, 0),
      totalAsignado: reportes.reduce((acc, r) => acc + r.resumen.totalAsignado, 0),
      totalDeficit: reportes.reduce((acc, r) => acc + r.resumen.totalDeficit, 0),
    },
    frentes: reportes,
  };
}
