import { randomUUID } from 'node:crypto';
import { Prisma, RolUsuario } from '@prisma/client';
import { CONTEXTO_NOTIFICACIONES } from '../notificaciones/notificaciones.config';
import { PrismaService } from './prisma.service';

const url = process.env.SCRUM28_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('SCRUM-28 RLS con un rol PostgreSQL NOBYPASSRLS', () => {
  const empresaId = randomUUID();
  const mineraId = randomUUID();
  const cargoId = randomUUID();
  const tipoId = randomUUID();
  const trabajadorIds = [randomUUID(), randomUUID()];
  let prisma: PrismaService;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: url });
    await prisma.$executeRaw`CREATE ROLE scrum28_pruebas_rls NOLOGIN NOBYPASSRLS`;
    await prisma.$executeRaw`GRANT USAGE ON SCHEMA public TO scrum28_pruebas_rls`;
    await prisma.$executeRaw`GRANT SELECT ON trabajador, documento, trabajador_estado_contexto TO scrum28_pruebas_rls`;

    await prisma.empresa.create({ data: { id: empresaId, razonSocial: 'Prueba SCRUM-28', ruc: empresaId } });
    await prisma.minera.create({ data: { id: mineraId, nombre: mineraId } });
    await prisma.cargo.create({ data: { id: cargoId, nombre: cargoId } });
    await prisma.documentoTipo.create({ data: { id: tipoId, nombre: 'Documento de prueba', categoria: 'IDENTIDAD' } });
    for (const id of trabajadorIds) {
      await prisma.trabajador.create({ data: {
        id, empresaId, nombres: 'Prueba', apellidos: 'RLS', dni: id, fechaIngreso: new Date('2026-01-01'),
        documentos: { create: { documentoTipoId: tipoId, archivoUrl: 'prueba' } },
        estadosContexto: { create: { mineraId, cargoId } },
      } });
    }
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.trabajadorEstadoContexto.deleteMany({ where: { mineraId } });
      await prisma.documento.deleteMany({ where: { documentoTipoId: tipoId } });
      await prisma.trabajador.deleteMany({ where: { empresaId } });
      await prisma.documentoTipo.deleteMany({ where: { id: tipoId } });
      await prisma.cargo.deleteMany({ where: { id: cargoId } });
      await prisma.minera.deleteMany({ where: { id: mineraId } });
      await prisma.empresa.deleteMany({ where: { id: empresaId } });
      await prisma.$executeRaw`DROP OWNED BY scrum28_pruebas_rls`;
      await prisma.$executeRaw`DROP ROLE scrum28_pruebas_rls`;
    } finally {
      await prisma.$disconnect();
    }
  });

  async function leer(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`SET LOCAL ROLE scrum28_pruebas_rls`;
    const trabajador = await tx.trabajador.findMany({ where: { empresaId }, select: { id: true } });
    const documentos = await tx.documento.findMany({ where: { documentoTipoId: tipoId }, select: { trabajadorId: true } });
    const contextos = await tx.trabajadorEstadoContexto.findMany({ where: { mineraId }, select: { trabajadorId: true } });
    return [trabajador.map(fila => fila.id), documentos.map(fila => fila.trabajadorId), contextos.map(fila => fila.trabajadorId)]
      .map(ids => ids.sort());
  }

  it('deniega la lectura si la transacción omite el contexto', async () => {
    await expect(prisma.$transaction(leer)).resolves.toEqual([[], [], []]);
  });

  it.each(['', 'ROL_DESCONOCIDO', 'TRABAJADOR'])('deniega el contexto %j si carece de identidad permitida', async (rol) => {
    await expect(prisma.withRlsContext({ rol }, leer)).resolves.toEqual([[], [], []]);
  });

  it('limita al trabajador a sus propias filas en cada tabla y aísla la siguiente transacción', async () => {
    for (const trabajadorId of trabajadorIds) {
      await expect(prisma.withRlsContext({ rol: RolUsuario.TRABAJADOR, trabajadorId }, leer))
        .resolves.toEqual([[trabajadorId], [trabajadorId], [trabajadorId]]);
    }
    await expect(prisma.withRlsContext({ rol: RolUsuario.TRABAJADOR }, leer)).resolves.toEqual([[], [], []]);
    await expect(prisma.$transaction(leer)).resolves.toEqual([[], [], []]);
  });

  it.each(['RRHH', 'OPERACIONES', 'GERENCIA', 'SUPER_ADMIN', CONTEXTO_NOTIFICACIONES.rol])(
    'permite leer los registros de prueba con el rol explícito %s',
    async (rol) => {
      const ids = [...trabajadorIds].sort();
      await expect(prisma.withRlsContext({ rol }, leer)).resolves.toEqual([ids, ids, ids]);
    },
  );
});
