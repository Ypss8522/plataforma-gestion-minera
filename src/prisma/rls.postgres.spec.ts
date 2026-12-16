import { randomUUID } from 'node:crypto';
import { Prisma, RolUsuario } from '@prisma/client';
import { CONTEXTO_NOTIFICACIONES } from '../notificaciones/notificaciones.config';
import { PrismaService } from './prisma.service';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

suite('SCRUM-28 RLS con un rol PostgreSQL NOBYPASSRLS', () => {
  const empresaId = randomUUID();
  const mineraId = randomUUID();
  const cargoId = randomUUID();
  const tipoId = randomUUID();
  const trabajadorIds = [randomUUID(), randomUUID()];
  let prisma: PrismaService;
  let runtime: PrismaService;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });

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
    } finally {
      await prisma.$disconnect();
      await runtime?.$disconnect();
    }
  });

  async function leer(tx: Prisma.TransactionClient) {
    const trabajador = await tx.trabajador.findMany({ where: { empresaId }, select: { id: true } });
    const documentos = await tx.documento.findMany({ where: { documentoTipoId: tipoId }, select: { trabajadorId: true } });
    const contextos = await tx.trabajadorEstadoContexto.findMany({ where: { mineraId }, select: { trabajadorId: true } });
    return [trabajador.map(fila => fila.id), documentos.map(fila => fila.trabajadorId), contextos.map(fila => fila.trabajadorId)]
      .map(ids => ids.sort());
  }

  it('conecta directamente como minera_app con RLS efectivo', async () => {
    const roles = await runtime.$queryRaw`
      SELECT current_user::text AS rol, row_security_active('public.trabajador') AS rls
    `;
    expect(roles).toEqual([{ rol: 'minera_app', rls: true }]);
  });

  it('deniega la lectura si la transacción omite el contexto', async () => {
    await expect(runtime.$transaction(leer)).resolves.toEqual([[], [], []]);
  });

  it.each(['', 'ROL_DESCONOCIDO'])('rechaza el rol %j antes de ejecutar la consulta', async (rol) => {
    const consulta = jest.fn(leer);
    await expect(runtime.withRlsContext({ rol, empresaId }, consulta)).rejects.toThrow(TypeError);
    expect(consulta).not.toHaveBeenCalled();
    await expect(runtime.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.rol', ${rol}, true)`;
      return leer(tx);
    })).resolves.toEqual([[], [], []]);
  });

  it('rechaza identificadores con un carácter nulo', async () => {
    await expect(runtime.withRlsContext({ rol: RolUsuario.RRHH, empresaId: 'empresa\0' }, leer))
      .rejects.toThrow(TypeError);
  });

  it('conserva un identificador de texto con apóstrofe como valor de la transacción', async () => {
    const titular = "empresa de O'Hara";
    const resultado = await runtime.withRlsContext({ rol: RolUsuario.RRHH, empresaId: titular }, (tx) =>
      tx.$queryRaw`SELECT current_setting('app.rol') AS rol, current_setting('app.empresa_id') AS empresa`);
    expect(resultado).toEqual([{ rol: RolUsuario.RRHH, empresa: titular }]);
  });

  it('limita al trabajador a sus propias filas en cada tabla y aísla la siguiente transacción', async () => {
    for (const trabajadorId of trabajadorIds) {
      await expect(runtime.withRlsContext({ rol: RolUsuario.TRABAJADOR, trabajadorId }, leer))
        .resolves.toEqual([[trabajadorId], [trabajadorId], [trabajadorId]]);
    }
    await expect(runtime.withRlsContext({ rol: RolUsuario.TRABAJADOR }, leer)).resolves.toEqual([[], [], []]);
    await expect(runtime.$transaction(leer)).resolves.toEqual([[], [], []]);
  });

  it.each(['RRHH', 'OPERACIONES', 'GERENCIA', 'SUPER_ADMIN', CONTEXTO_NOTIFICACIONES.rol])(
    'permite leer los registros de prueba con el rol explícito %s',
    async (rol) => {
      const ids = [...trabajadorIds].sort();
      await expect(runtime.withRlsContext({ rol, empresaId }, leer)).resolves.toEqual([ids, ids, ids]);
    },
  );
});
