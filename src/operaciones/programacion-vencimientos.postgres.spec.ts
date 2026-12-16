import { randomInt, randomUUID } from 'node:crypto';
import { RolEnFrente, TipoAsignacion } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OperacionesService } from './operaciones.service';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

suite('SCRUM-19 en PostgreSQL', () => {
  const empresaId = randomUUID();
  const mineraId = randomUUID();
  const cargoId = randomUUID();
  const trabajadorId = randomUUID();
  const trabajadorRenovadoId = randomUUID();
  const trabajadorSinCargoId = randomUUID();
  const trabajadoresIds = [trabajadorId, trabajadorRenovadoId, trabajadorSinCargoId];
  const documentoTipoId = randomUUID();
  const frenteTrabajoId = randomUUID();
  const frenteEditarId = randomUUID();
  const usuarioId = randomUUID();
  const actor = { usuarioId, rol: 'OPERACIONES', email: 'pruebas@example.test', empresaId, trabajadorId: null };
  const dto = { trabajadorId, rolEnFrente: RolEnFrente.AYUDANTE, tipoAsignacion: TipoAsignacion.FIJO };
  let prisma: PrismaService;
  let runtime: PrismaService;
  let servicio: OperacionesService;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });
    servicio = new OperacionesService(runtime, new VencimientosProgramacionService());
    const dniBase = randomInt(10000000, 99999997);
    await prisma.$transaction(async tx => {
      await tx.empresa.create({ data: { id: empresaId, razonSocial: 'Empresa de prueba', ruc: empresaId } });
      await tx.minera.create({ data: { id: mineraId, nombre: `Minera de prueba ${mineraId}` } });
      await tx.empresaMinera.create({ data: { empresaId, mineraId } });
      await tx.cargo.create({ data: { id: cargoId, nombre: `Cargo de prueba ${cargoId}` } });
      await tx.trabajador.createMany({ data: trabajadoresIds.map((id, indice) => ({
        id, empresaId, nombres: 'Ana', apellidos: 'Prueba',
        dni: String(dniBase + indice), fechaIngreso: new Date('2026-01-01'),
      })) });
      await tx.documentoTipo.create({ data: { id: documentoTipoId, nombre: 'Licencia de prueba', categoria: 'LICENCIA' } });
      await tx.matrizRequisito.create({ data: { mineraId, cargoId, documentoTipoId, vigenteDesde: new Date('2026-01-01') } });
      await tx.documento.createMany({ data: [
        { trabajadorId, fechaVencimiento: new Date('2026-12-07'), estadoSemaforo: 'VERDE' } as const,
        { trabajadorId: trabajadorRenovadoId, fechaVencimiento: new Date('2026-12-04'), estadoSemaforo: 'ROJO' } as const,
        { trabajadorId: trabajadorRenovadoId, fechaVencimiento: new Date('2026-12-11'), estadoSemaforo: 'AMARILLO' } as const,
      ].map(documento => ({ ...documento, documentoTipoId, archivoUrl: 'dato-ficticio' })) });
      await tx.trabajadorEstadoContexto.createMany({ data: [trabajadorId, trabajadorRenovadoId].map(id => ({
        trabajadorId: id, mineraId, cargoId, es100Porciento: true,
      })) });
      await tx.frenteTrabajo.create({ data: {
        id: frenteTrabajoId, mineraId, empresaId, nombre: 'Frente de prueba', fechaInicio: new Date('2026-12-05'), fechaFin: new Date('2026-12-10'),
      } });
      await tx.frenteTrabajo.create({ data: {
        id: frenteEditarId, mineraId, empresaId, nombre: 'Frente para edición',
        fechaInicio: new Date('2026-12-05'), fechaFin: new Date('2026-12-06'),
      } });
    });
  });

  afterAll(async () => {
    try {
      await prisma.$transaction(async tx => {
        await tx.auditoriaLog.deleteMany({ where: { usuarioId } });
        await tx.frenteTrabajoMiembro.deleteMany({ where: { frenteTrabajoId: { in: [frenteTrabajoId, frenteEditarId] } } });
        await tx.frenteTrabajo.deleteMany({ where: { id: { in: [frenteTrabajoId, frenteEditarId] } } });
        await tx.trabajadorEstadoContexto.deleteMany({ where: { trabajadorId: { in: trabajadoresIds } } });
        await tx.documento.deleteMany({ where: { trabajadorId: { in: trabajadoresIds } } });
        await tx.matrizRequisito.deleteMany({ where: { documentoTipoId } });
        await tx.documentoTipo.deleteMany({ where: { id: documentoTipoId } });
        await tx.trabajador.deleteMany({ where: { id: { in: trabajadoresIds } } });
        await tx.cargo.deleteMany({ where: { id: cargoId } });
        await tx.empresaMinera.deleteMany({ where: { mineraId } });
        await tx.minera.deleteMany({ where: { id: mineraId } });
        await tx.empresa.deleteMany({ where: { id: empresaId } });
      });
    } finally {
      await prisma.$disconnect();
      await runtime?.$disconnect();
    }
  });

  it('bloquea la asignación y deja la auditoría persistida cuando GERENCIA autoriza el override', async () => {
    const gerencia = { ...actor, rol: 'GERENCIA' };
    await expect(servicio.agregarMiembro(frenteTrabajoId, dto, gerencia)).rejects.toMatchObject({
      status: 409, response: { error: { code: 'TRABAJADOR_NO_DISPONIBLE', detalle: {
        requiereOverride: true, documentosBloqueantes: [{ documentoTipoId, diasDiferencia: 2, estado: 'AMARILLO', fechaVencimiento: new Date('2026-12-07') }],
      } } },
    });
    expect(await prisma.frenteTrabajoMiembro.count({ where: { frenteTrabajoId, trabajadorId } })).toBe(0);

    const motivo = 'Cobertura excepcional de prueba';
    const asignacion = await servicio.agregarMiembro(frenteTrabajoId, { ...dto, forzarOverride: true, overrideMotivo: motivo }, gerencia);
    expect(asignacion).toMatchObject({ estadoAsignacion: 'CONFIRMADA_CON_OVERRIDE', alerta: {
      requiereOverride: true, documentosBloqueantes: [{ documentoTipoId, diasDiferencia: 2, estado: 'AMARILLO' }],
    } });
    expect(await prisma.frenteTrabajoMiembro.findUnique({ where: { id: asignacion.id } })).toMatchObject({
      fueOverride: true, overridePor: usuarioId, overrideMotivo: motivo,
    });
    expect(await prisma.auditoriaLog.findMany({ where: { usuarioId, entidadId: asignacion.id } })).toMatchObject([{
      accion: 'OVERRIDE_ASIGNACION', entidadId: asignacion.id, detalle: { trabajadorId, motivo },
    }]);
  });

  it('confirma la asignación sin override si la renovación cubre el frente', async () => {
    const asignacion = await servicio.agregarMiembro(frenteTrabajoId, { ...dto, trabajadorId: trabajadorRenovadoId }, actor);
    expect(asignacion).toMatchObject({ estadoAsignacion: 'CONFIRMADA', alerta: {
      requiereOverride: false, documentosBloqueantes: [], documentosFaltantes: [],
    } });
    expect(await prisma.auditoriaLog.count({ where: { entidadId: asignacion.id } })).toBe(0);
  });

  it('reporta el cargo no determinado y exige un override con motivo registrado', async () => {
    const datos = { ...dto, trabajadorId: trabajadorSinCargoId };
    const alerta = { codigo: 'CARGO_NO_DETERMINADO', requiereOverride: true, documentosBloqueantes: [], documentosFaltantes: [] };
    await expect(servicio.agregarMiembro(frenteTrabajoId, datos, actor)).rejects.toMatchObject({
      status: 409, response: { error: { code: 'CARGO_NO_DETERMINADO', detalle: alerta } },
    });
    await expect(servicio.agregarMiembro(frenteTrabajoId, { ...datos, forzarOverride: true, overrideMotivo: '  ' }, actor))
      .rejects.toMatchObject({ status: 400, response: { error: { code: 'OVERRIDE_MOTIVO_REQUERIDO' } } });
    expect(await prisma.frenteTrabajoMiembro.count({ where: { frenteTrabajoId, trabajadorId: trabajadorSinCargoId } })).toBe(0);

    const motivo = 'Autorización excepcional de prueba';
    const asignacion = await servicio.agregarMiembro(frenteTrabajoId, { ...datos, forzarOverride: true, overrideMotivo: motivo }, actor);
    expect(asignacion).toMatchObject({ estadoAsignacion: 'CONFIRMADA_CON_OVERRIDE', alerta });
    expect(await prisma.auditoriaLog.findFirst({ where: { usuarioId, entidadId: asignacion.id } })).toMatchObject({
      accion: 'OVERRIDE_ASIGNACION', detalle: { trabajadorId: trabajadorSinCargoId, motivo, codigoAlerta: 'CARGO_NO_DETERMINADO' },
    });
  });

  it('bloquea la ampliación con vencimientos y permite una excepción auditada o acortar el rango', async () => {
    const afectado = await servicio.agregarMiembro(frenteEditarId, dto, actor);
    const disponible = await servicio.agregarMiembro(frenteEditarId, { ...dto, trabajadorId: trabajadorRenovadoId }, actor);
    const fechas = { fechaFin: '2026-12-10' };

    await expect(servicio.actualizarFrenteTrabajo(frenteEditarId, fechas, actor)).rejects.toMatchObject({
      status: 409, response: { error: { code: 'FECHAS_FRENTE_CON_ALERTAS', detalle: {
        miembrosAfectados: [{ miembroId: afectado.id, documentosBloqueantes: [{ documentoTipoId, estado: 'AMARILLO' }] }],
      } } },
    });
    await expect(prisma.frenteTrabajo.findUnique({ where: { id: frenteEditarId } }))
      .resolves.toMatchObject({ fechaFin: new Date('2026-12-06') });
    const override = { ...fechas, forzarOverride: true, overrideMotivo: 'Trabajo urgente' };
    await expect(servicio.actualizarFrenteTrabajo(frenteEditarId, override, { ...actor, rol: 'RRHH' }))
      .rejects.toMatchObject({ status: 403 });
    await expect(servicio.actualizarFrenteTrabajo(frenteEditarId, { ...override, overrideMotivo: ' ' }, actor))
      .rejects.toMatchObject({ status: 400 });
    await expect(servicio.actualizarFrenteTrabajo(frenteEditarId, override, actor))
      .resolves.toMatchObject({ fechaFin: new Date('2026-12-10') });
    await expect(prisma.auditoriaLog.findFirst({ where: { entidadId: frenteEditarId } }))
      .resolves.toMatchObject({ accion: 'OVERRIDE_FECHAS_FRENTE', detalle: { miembroIds: [afectado.id], motivo: 'Trabajo urgente' } });
    await expect(prisma.frenteTrabajoMiembro.findUnique({ where: { id: disponible.id } })).resolves.toMatchObject({ fueOverride: false });
    await expect(servicio.actualizarFrenteTrabajo(frenteEditarId, { fechaFin: '2026-12-06' }, actor))
      .resolves.toMatchObject({ fechaFin: new Date('2026-12-06') });
  });
});
