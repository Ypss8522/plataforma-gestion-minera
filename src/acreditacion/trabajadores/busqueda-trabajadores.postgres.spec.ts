import { randomInt, randomUUID } from 'node:crypto';
import { EstadoGeneralTrabajador, EstadoSemaforo, Prisma } from '@prisma/client';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { TrabajadoresService } from './trabajadores.service';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

suite('SCRUM-17 con PostgreSQL', () => {
  const codigo = randomUUID().slice(0, 8);
  const empresaId = randomUUID();
  const catalogo = [
    { nombre: 'Licencia A-III', categoria: 'LICENCIA' },
    { nombre: 'Examen médico', categoria: 'MEDICO' },
    { nombre: 'Curso de seguridad', categoria: 'CURSO' },
    { nombre: 'Curso de transporte', categoria: 'CURSO' },
    { nombre: 'Curso de inducción', categoria: 'CURSO' },
    { nombre: 'DNI', categoria: 'IDENTIDAD' },
  ] satisfies Pick<Prisma.DocumentoTipoCreateManyInput, 'nombre' | 'categoria'>[];
  const tiposDocumento = catalogo.map(tipo => ({ ...tipo, id: randomUUID() }));
  const ids = ['rojo', 'amarillo', 'verde', 'sinDocumentos', 'inactivo', 'otro'].map(() => randomUUID());
  const idsEvidencia = Array.from({ length: 4 }, () => randomUUID());
  const tagIds = [randomUUID(), randomUUID(), randomUUID()];
  const actor: JwtPayload = { usuarioId: 'rrhh-prueba', rol: 'RRHH', email: 'rrhh@example.test', empresaId, trabajadorId: null };
  const fechaAntigua = new Date('2026-11-21T23:00:00Z');
  const fechaReciente = new Date('2026-12-03T06:00:00Z');
  let prisma: PrismaService;
  let runtime: PrismaService;
  let servicio: TrabajadoresService;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });
    servicio = new TrabajadoresService(runtime);
    const dniInicial = randomInt(10000000, 99999990);
    const datos = [
      { nombres: 'Ana', apellidos: `Pérez ${codigo}` },
      { nombres: 'Bruno', apellidos: `Pérez ${codigo}` },
      { nombres: 'Carla', apellidos: `Pérez ${codigo}`, estadoGeneral: EstadoGeneralTrabajador.BLOQUEADO_TRANSPORTE },
      { nombres: 'Diego', apellidos: `Pérez ${codigo}` },
      { nombres: 'Eva', apellidos: `Pérez ${codigo}`, estadoGeneral: EstadoGeneralTrabajador.INACTIVO },
      { nombres: 'Felipe', apellidos: `Quispe ${codigo}` },
      ...['Ana', 'Bruno', 'Carla', 'Diego'].map(nombres => ({ nombres, apellidos: `Renovación ${codigo}` })),
    ];
    const doc = (
      trabajadorId: string, tipo: number, estadoSemaforo: EstadoSemaforo,
      vencimiento = '2099-01-01', estadoActualizadoEn: Date | null = fechaReciente,
    ): Prisma.DocumentoCreateManyInput => ({
      trabajadorId, documentoTipoId: tiposDocumento[tipo].id, estadoSemaforo, estadoActualizadoEn,
      archivoUrl: 'dato-ficticio', fechaVencimiento: new Date(vencimiento),
    });
    const todosIds = [...ids, ...idsEvidencia];
    await prisma.$transaction(async tx => {
      await tx.empresa.create({ data: { id: empresaId, razonSocial: 'Empresa ficticia SCRUM-17', ruc: `prueba-${codigo}` } });
      await tx.documentoTipo.createMany({ data: tiposDocumento });
      await tx.trabajador.createMany({ data: datos.map((dato, i) => ({
        ...dato, id: todosIds[i], dni: String(dniInicial + i), empresaId, fechaIngreso: new Date('2026-01-01'),
      })) });
      await tx.documento.createMany({ data: [
        doc(ids[0], 0, 'ROJO', undefined, fechaAntigua), doc(ids[0], 1, 'ROJO'), doc(ids[0], 2, 'AMARILLO'),
        doc(ids[0], 3, 'AMARILLO'), doc(ids[0], 4, 'AMARILLO'), doc(ids[0], 5, 'VERDE'),
        doc(ids[1], 0, 'AMARILLO', undefined, null), doc(ids[1], 1, 'VERDE'), doc(ids[2], 0, 'VERDE'),
        doc(idsEvidencia[0], 0, 'ROJO', '2025-01-01', fechaAntigua), doc(idsEvidencia[0], 0, 'VERDE'),
        doc(idsEvidencia[1], 2, 'AMARILLO'), doc(idsEvidencia[1], 2, 'VERDE'),
        doc(idsEvidencia[2], 2, 'ROJO'), doc(idsEvidencia[2], 2, 'AMARILLO'), doc(idsEvidencia[2], 2, 'AMARILLO'),
        doc(idsEvidencia[3], 2, 'ROJO'), doc(idsEvidencia[3], 2, 'ROJO'), doc(idsEvidencia[3], 3, 'VERDE'),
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
        await tx.documento.deleteMany({ where: { trabajadorId: { in: [...ids, ...idsEvidencia] } } });
        await tx.trabajador.deleteMany({ where: { empresaId } });
        await tx.tag.deleteMany({ where: { id: { in: tagIds } } });
        await tx.documentoTipo.deleteMany({ where: { id: { in: tiposDocumento.map(tipo => tipo.id) } } });
        await tx.empresa.deleteMany({ where: { id: empresaId } });
      });
    } finally {
      await prisma.$disconnect();
      await runtime?.$disconnect();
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

  it('usa los colores persistidos, cuenta tipos distintos y deduplica cargos sin exponer DNI', async () => {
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

  it('devuelve la fecha más antigua, o null si falta una fecha o el trabajador no tiene documentos', async () => {
    const { trabajadores } = await buscar(`rez ${codigo}`);
    expect(trabajadores.map(({ estadoActualizadoEn }) => estadoActualizadoEn))
      .toEqual([fechaAntigua.toISOString(), null, fechaReciente.toISOString(), null]);
    const renovaciones = await buscar(`renovacion ${codigo}`);
    expect(renovaciones.trabajadores.find(({ id }) => id === idsEvidencia[0])).toMatchObject({
      peorEstado: 'VERDE',
      estadoActualizadoEn: fechaAntigua.toISOString(),
    });
  });

  it.each([
    ['licencia vencida con renovación vigente', 0, 'VERDE', 0, 0],
    ['amarillo y verde del mismo tipo', 1, 'VERDE', 0, 0],
    ['rojo y amarillos del mismo tipo', 2, 'AMARILLO', 1, 0],
    ['un tipo rojo con dos cargas y otro verde', 3, 'ROJO', 0, 1],
  ])('selecciona la mejor evidencia por tipo para %s', async (_caso, indice, peorEstado, documentosAmarillos, documentosRojos) => {
    const resultado = await buscar(`renovacion ${codigo}`);
    expect(resultado.trabajadores.find(({ id }) => id === idsEvidencia[indice]))
      .toMatchObject({ peorEstado, documentosAmarillos, documentosRojos });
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
