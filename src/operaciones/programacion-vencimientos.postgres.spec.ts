import { randomInt, randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { RolEnFrente, TipoAsignacion } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OperacionesService } from './operaciones.service';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

const url = process.env.SCRUM19_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('SCRUM-19 en PostgreSQL', () => {
  const empresaId = randomUUID();
  const mineraId = randomUUID();
  const cargoId = randomUUID();
  const trabajadorId = randomUUID();
  const documentoTipoId = randomUUID();
  const frenteTrabajoId = randomUUID();
  const usuarioId = randomUUID();
  let prisma: PrismaService;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: url });
    await prisma.$transaction(async tx => {
      await tx.empresa.create({ data: { id: empresaId, razonSocial: 'Empresa de prueba', ruc: empresaId } });
      await tx.minera.create({ data: { id: mineraId, nombre: `Minera de prueba ${mineraId}` } });
      await tx.cargo.create({ data: { id: cargoId, nombre: `Cargo de prueba ${cargoId}` } });
      await tx.trabajador.create({ data: {
        id: trabajadorId, empresaId, nombres: 'Ana', apellidos: 'Prueba',
        dni: String(randomInt(10000000, 99999999)), fechaIngreso: new Date('2026-01-01'),
      } });
      await tx.documentoTipo.create({ data: { id: documentoTipoId, nombre: 'Licencia de prueba', categoria: 'LICENCIA' } });
      await tx.matrizRequisito.create({ data: { mineraId, cargoId, documentoTipoId, vigenteDesde: new Date('2026-01-01') } });
      await tx.documento.create({ data: {
        trabajadorId, documentoTipoId, archivoUrl: 'dato-ficticio', fechaVencimiento: new Date('2026-12-07'), estadoSemaforo: 'VERDE',
      } });
      await tx.trabajadorEstadoContexto.create({ data: { trabajadorId, mineraId, cargoId, es100Porciento: true } });
      await tx.frenteTrabajo.create({ data: {
        id: frenteTrabajoId, mineraId, nombre: 'Frente de prueba', fechaInicio: new Date('2026-12-05'), fechaFin: new Date('2026-12-10'),
      } });
    });
  });

  afterAll(async () => {
    try {
      await prisma.$transaction(async tx => {
        await tx.auditoriaLog.deleteMany({ where: { usuarioId } });
        await tx.frenteTrabajoMiembro.deleteMany({ where: { frenteTrabajoId } });
        await tx.frenteTrabajo.deleteMany({ where: { id: frenteTrabajoId } });
        await tx.trabajadorEstadoContexto.deleteMany({ where: { trabajadorId } });
        await tx.documento.deleteMany({ where: { trabajadorId } });
        await tx.matrizRequisito.deleteMany({ where: { documentoTipoId } });
        await tx.documentoTipo.deleteMany({ where: { id: documentoTipoId } });
        await tx.trabajador.deleteMany({ where: { id: trabajadorId } });
        await tx.cargo.deleteMany({ where: { id: cargoId } });
        await tx.minera.deleteMany({ where: { id: mineraId } });
        await tx.empresa.deleteMany({ where: { id: empresaId } });
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('bloquea la asignación y deja la auditoría persistida cuando GERENCIA autoriza el override', async () => {
    const servicio = new OperacionesService(prisma, new VencimientosProgramacionService());
    const actor = { usuarioId, rol: 'GERENCIA', email: 'pruebas@example.test', empresaId, trabajadorId: null };
    const dto = { trabajadorId, rolEnFrente: RolEnFrente.AYUDANTE, tipoAsignacion: TipoAsignacion.FIJO };
    await expect(servicio.agregarMiembro(frenteTrabajoId, dto, actor)).rejects.toThrow(ConflictException);
    expect(await prisma.frenteTrabajoMiembro.count({ where: { frenteTrabajoId } })).toBe(0);
    expect(await prisma.auditoriaLog.count({ where: { usuarioId } })).toBe(0);

    const motivo = 'Cobertura excepcional de prueba';
    const asignacion = await servicio.agregarMiembro(frenteTrabajoId, { ...dto, forzarOverride: true, overrideMotivo: motivo }, actor);
    expect(asignacion).toMatchObject({ estadoAsignacion: 'CONFIRMADA_CON_OVERRIDE', alerta: {
      requiereOverride: true, documentosBloqueantes: [{ documentoTipoId, diasDiferencia: 2, estado: 'AMARILLO' }],
    } });
    expect(await prisma.frenteTrabajoMiembro.findUnique({ where: { id: asignacion.id } })).toMatchObject({
      fueOverride: true, overridePor: usuarioId, overrideMotivo: motivo,
    });
    expect(await prisma.auditoriaLog.findMany({ where: { usuarioId } })).toMatchObject([{
      accion: 'OVERRIDE_ASIGNACION', entidadId: asignacion.id, detalle: { trabajadorId, motivo },
    }]);
  });
});
