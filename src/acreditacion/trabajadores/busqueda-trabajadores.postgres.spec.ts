import { randomInt, randomUUID } from 'node:crypto';
import { EstadoGeneralTrabajador, EstadoSemaforo, Prisma } from '@prisma/client';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { TrabajadoresService } from './trabajadores.service';

const url = process.env.SCRUM17_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('SCRUM-17 con PostgreSQL', () => {
  const codigo = randomUUID().slice(0, 8);
  const empresaId = randomUUID();
  const documentoTipoId = randomUUID();
  const ids = ['rojo', 'amarillo', 'verde', 'sinDocumentos', 'inactivo', 'otro'].map(() => randomUUID());
  const tagIds = [randomUUID(), randomUUID(), randomUUID()];
  const actor: JwtPayload = { usuarioId: 'rrhh-prueba', rol: 'RRHH', email: 'rrhh@example.test', empresaId, trabajadorId: null };
  let prisma: PrismaService;
  let servicio: TrabajadoresService;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: url });
    servicio = new TrabajadoresService(prisma);
    const dniInicial = randomInt(10000000, 99999990);
    const datos = [
      { nombres: 'Ana', apellidos: `Pérez ${codigo}` },
      { nombres: 'Bruno', apellidos: `Pérez ${codigo}` },
      { nombres: 'Carla', apellidos: `Pérez ${codigo}`, estadoGeneral: EstadoGeneralTrabajador.BLOQUEADO_TRANSPORTE },
      { nombres: 'Diego', apellidos: `Pérez ${codigo}` },
      { nombres: 'Eva', apellidos: `Pérez ${codigo}`, estadoGeneral: EstadoGeneralTrabajador.INACTIVO },
      { nombres: 'Felipe', apellidos: `Quispe ${codigo}` },
    ];
    const doc = (trabajadorId: string, estadoSemaforo: EstadoSemaforo): Prisma.DocumentoCreateManyInput => ({
      trabajadorId, documentoTipoId, estadoSemaforo, archivoUrl: 'dato-ficticio', fechaVencimiento: new Date('2099-01-01'),
    });
    await prisma.$transaction(async tx => {
      await tx.empresa.create({ data: { id: empresaId, razonSocial: 'Empresa ficticia SCRUM-17', ruc: `prueba-${codigo}` } });
      await tx.documentoTipo.create({ data: { id: documentoTipoId, nombre: 'Tipo ficticio SCRUM-17', categoria: 'CURSO' } });
      await tx.trabajador.createMany({ data: datos.map((dato, i) => ({
        ...dato, id: ids[i], dni: String(dniInicial + i), empresaId, fechaIngreso: new Date('2026-01-01'),
      })) });
      await tx.documento.createMany({ data: [
        doc(ids[0], 'ROJO'), doc(ids[0], 'ROJO'), doc(ids[0], 'AMARILLO'),
        doc(ids[0], 'AMARILLO'), doc(ids[0], 'AMARILLO'), doc(ids[0], 'VERDE'),
        doc(ids[1], 'AMARILLO'), doc(ids[1], 'VERDE'), doc(ids[2], 'VERDE'),
      ] });
      await tx.tag.createMany({ data: [
        { id: tagIds[0], nombre: `Supervisor ${codigo}` },
        { id: tagIds[1], nombre: `supervisor  ${codigo}` },
        { id: tagIds[2], nombre: `Mecánico ${codigo}` },
      ] });
      await tx.trabajadorTag.createMany({ data: tagIds.map(tagId => ({ trabajadorId: ids[0], tagId })) });
    });
  });

  afterAll(async () => {
    try {
      await prisma.$transaction(async tx => {
        await tx.trabajadorTag.deleteMany({ where: { trabajadorId: { in: ids } } });
        await tx.documento.deleteMany({ where: { trabajadorId: { in: ids } } });
        await tx.trabajador.deleteMany({ where: { empresaId } });
        await tx.tag.deleteMany({ where: { id: { in: tagIds } } });
        await tx.documentoTipo.deleteMany({ where: { id: documentoTipoId } });
        await tx.empresa.deleteMany({ where: { id: empresaId } });
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  const buscar = (apellido: string, { pagina = 1, limite = 25, incluirInactivos = false } = {}) =>
    servicio.buscar({ apellido, pagina, limite, incluirInactivos }, actor);

  it.each(['EREZ', 'e\u0301rez', 'éReZ'])('encuentra el mismo fragmento con %s', async termino => {
    const resultado = await buscar(`${termino} ${codigo}`);
    expect(resultado.total).toBe(4);
    expect(resultado.trabajadores.map(({ id }) => id)).toEqual(ids.slice(0, 4));
  });

  it('pagina de forma estable y mantiene el total en páginas vacías', async () => {
    const pagina1 = await buscar(`rez ${codigo}`, { pagina: 1, limite: 2 });
    const pagina2 = await buscar(`rez ${codigo}`, { pagina: 2, limite: 2 });
    expect(pagina1).toMatchObject({ total: 4, pagina: 1, limite: 2 });
    expect([...pagina1.trabajadores, ...pagina2.trabajadores].map(({ id }) => id)).toEqual(ids.slice(0, 4));
    await expect(buscar(`rez ${codigo}`, { pagina: 3, limite: 2 })).resolves.toEqual({ total: 4, trabajadores: [], pagina: 3, limite: 2 });
  });

  it('usa los colores persistidos, cuenta documentos y deduplica cargos sin exponer DNI', async () => {
    const { trabajadores } = await buscar(`rez ${codigo}`);
    expect(trabajadores.map(({ peorEstado, documentosAmarillos, documentosRojos }) =>
      [peorEstado, documentosAmarillos, documentosRojos])).toEqual([
      ['ROJO', 3, 2], ['AMARILLO', 1, 0], ['VERDE', 0, 0], [null, 0, 0],
    ]);
    expect(trabajadores[0].cargos.map(cargo => cargo.toLowerCase().replace(/\s+/g, ' ')).sort())
      .toEqual([`mecánico ${codigo}`, `supervisor ${codigo}`]);
    expect(trabajadores[0]).not.toHaveProperty('dni');
    expect(trabajadores[0]).not.toHaveProperty('telefono');
  });

  it('excluye inactivos por defecto y los incluye cuando se solicita', async () => {
    expect((await buscar(`rez ${codigo}`)).trabajadores.map(({ id }) => id)).toEqual(ids.slice(0, 4));
    expect((await buscar(`rez ${codigo}`, { incluirInactivos: true })).trabajadores.map(({ id }) => id)).toEqual(ids.slice(0, 5));
  });

  it('trata los comodines SQL como caracteres literales', async () => {
    await expect(buscar(`per_z ${codigo}`)).resolves.toMatchObject({ total: 0, trabajadores: [] });
    await expect(buscar(`per%z ${codigo}`)).resolves.toMatchObject({ total: 0, trabajadores: [] });
  });
});
