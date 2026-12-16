import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

const fechaInicio = new Date('2026-12-05');
const fechaFin = new Date('2026-12-10');
const parametros = { trabajadorId: 'trabajador', mineraId: 'minera', fechaInicio, fechaFin };
const requerido = { documentoTipoId: 'licencia', documentoTipo: 'Licencia A-III' };
const licencia = {
  cargoId: 'conductor', version: 1, obligatorio: true, documentoTipoId: 'licencia',
  documentoTipo: { nombre: 'Licencia A-III', requiereVencimiento: true },
};

function documento(vencimiento: string | null, extras = {}) {
  return { documentoTipoId: 'licencia', fechaEmision: null, fechaVencimiento: vencimiento && new Date(vencimiento), ...extras };
}

function preparar(documentos: ReturnType<typeof documento>[] = [], requisitos = [licencia]) {
  const tx = {
    trabajador: { findUnique: jest.fn().mockResolvedValue({ tags: [], estadosContexto: [{ cargoId: 'conductor' }] }) },
    cargo: { findMany: jest.fn().mockResolvedValue([]) },
    matrizRequisito: { findMany: jest.fn().mockResolvedValue(requisitos) },
    documento: { findMany: jest.fn().mockResolvedValue(documentos) },
  };
  const servicio = new VencimientosProgramacionService();
  return { tx, evaluar: (datos: Parameters<typeof servicio.evaluar>[1] = parametros) =>
    servicio.evaluar(tx as unknown as Prisma.TransactionClient, datos) };
}

it('acepta la evidencia que cubre todo el frente e ignora el color guardado', async () => {
  const { evaluar, tx } = preparar([documento('2026-12-11', { estadoSemaforo: 'ROJO' })]);
  await expect(evaluar()).resolves.toEqual({ requiereOverride: false, documentosBloqueantes: [], documentosFaltantes: [] });
  expect(tx.documento.findMany).toHaveBeenCalledWith({
    where: { trabajadorId: 'trabajador', documentoTipoId: { in: ['licencia'] }, reemplazadoPor: null },
    select: { documentoTipoId: true, fechaEmision: true, fechaVencimiento: true },
  });
});

it.each([
  ['2026-12-04', 'ROJO', -1],
  ['2026-12-05', 'AMARILLO', 0],
  ['2026-12-07', 'AMARILLO', 2],
  ['2026-12-10', 'AMARILLO', 5],
])('clasifica el vencimiento %s con el rango inclusivo', async (fecha, estado, diasDiferencia) => {
  await expect(preparar([documento(fecha, { estadoSemaforo: 'VERDE' })]).evaluar()).resolves.toEqual({
    requiereOverride: true, documentosFaltantes: [],
    documentosBloqueantes: [{ ...requerido, estado, diasDiferencia, fechaVencimiento: new Date(fecha) }],
  });
});

it('usa la mejor evidencia por tipo y conserva una sola alerta si la renovación no cubre todo el rango', async () => {
  const antigua = documento('2026-12-04');
  const renovada = documento('2026-12-07', { fechaEmision: new Date('2026-12-04') });
  const vigente = documento('2026-12-11');
  await expect(preparar([antigua, vigente, renovada]).evaluar()).resolves.toMatchObject({ requiereOverride: false, documentosBloqueantes: [] });
  await expect(preparar([renovada, antigua]).evaluar()).resolves.toMatchObject({ requiereOverride: true, documentosBloqueantes: [
    { ...requerido, estado: 'AMARILLO', diasDiferencia: 2 },
  ] });
});

it('ignora la renovación emitida después del inicio al evaluar evidencia disponible', async () => {
  const renovacionFutura = documento('2026-12-11', { fechaEmision: new Date('2026-12-06') });
  await expect(preparar([documento('2026-12-04'), renovacionFutura]).evaluar()).resolves.toMatchObject({
    requiereOverride: true, documentosBloqueantes: [{ ...requerido, estado: 'ROJO', diasDiferencia: -1 }],
  });
});

it.each([{ filas: [] }, { filas: [documento(null)] }])('informa un requisito faltante sin inventar fecha para $filas', async ({ filas }) => {
  await expect(preparar(filas).evaluar()).resolves.toEqual({ requiereOverride: true, documentosBloqueantes: [], documentosFaltantes: [requerido] });
});

it('evalúa solo el inicio si no hay fecha fin y rechaza un rango invertido', async () => {
  const { evaluar } = preparar([documento('2026-12-06')]);
  await expect(evaluar({ ...parametros, fechaFin: null })).resolves.toMatchObject({ requiereOverride: false });
  await expect(evaluar({ ...parametros, fechaFin: new Date('2026-12-04') })).rejects.toThrow(ConflictException);
});

it('usa la versión activa más alta por cargo y conserva solo tipos obligatorios', async () => {
  const { evaluar, tx } = preparar([], [
    licencia,
    { ...licencia, version: 2, obligatorio: false },
    { ...licencia, cargoId: 'supervisor', documentoTipoId: 'examen', documentoTipo: { nombre: 'Examen', requiereVencimiento: true } },
  ]);
  tx.trabajador.findUnique.mockResolvedValue({ tags: [{ tag: { nombre: ' supervisor ' } }], estadosContexto: [{ cargoId: 'conductor' }] });
  tx.cargo.findMany.mockResolvedValue([{ id: 'supervisor', nombre: 'Supervisor' }]);
  await expect(evaluar()).resolves.toMatchObject({ documentosFaltantes: [{ documentoTipoId: 'examen', documentoTipo: 'Examen' }] });
  expect(tx.matrizRequisito.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
    mineraId: 'minera', vigenteDesde: { lte: fechaInicio },
    OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fechaInicio } }], cargoId: { in: ['conductor', 'supervisor'] },
  } }));
});

it.each([
  { caso: 'sin tags', tags: [] },
  { caso: 'con un tag que no corresponde a un cargo', tags: [{ tag: { nombre: 'Tag sin cargo' } }] },
])(
  'exige override sin consultar matrices ni documentos $caso',
  async ({ tags }) => {
    const { evaluar, tx } = preparar();
    tx.trabajador.findUnique.mockResolvedValue({ tags, estadosContexto: [] });
    tx.cargo.findMany.mockResolvedValue([{ id: 'conductor', nombre: 'Conductor' }]);

    await expect(evaluar()).resolves.toEqual({
      codigo: 'CARGO_NO_DETERMINADO', requiereOverride: true, documentosBloqueantes: [], documentosFaltantes: [],
    });
    expect(tx.matrizRequisito.findMany).not.toHaveBeenCalled();
    expect(tx.documento.findMany).not.toHaveBeenCalled();
  },
);

it('permite documentos sin caducidad y no consulta documentos si no hay requisitos', async () => {
  await expect(preparar([documento(null)], [{ ...licencia, documentoTipo: { ...licencia.documentoTipo, requiereVencimiento: false } }]).evaluar())
    .resolves.toMatchObject({ requiereOverride: false });
  const { evaluar, tx } = preparar([], []);
  await expect(evaluar()).resolves.toMatchObject({ requiereOverride: false });
  expect(tx.documento.findMany).not.toHaveBeenCalled();
});

it('para escoltas bloquea una matriz sin requisitos obligatorios', async () => {
  const { evaluar, tx } = preparar([], [{ ...licencia, obligatorio: false }]);
  await expect(evaluar({ ...parametros, exigirRequisitos: true })).resolves.toEqual({
    codigo: 'MATRIZ_SIN_REQUISITOS', requiereOverride: true, documentosBloqueantes: [], documentosFaltantes: [],
  });
  expect(tx.documento.findMany).not.toHaveBeenCalled();
});
