import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma, RolUsuario } from '@prisma/client';
import { JwtStrategy } from '../auth/jwt.strategy';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { GerenciaModule } from './gerencia.module';
import { GerenciaService } from './gerencia.service';

const url = process.env.SCRUM22_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('SCRUM-22 HTTP, RLS y PostgreSQL', () => {
  const [empresaId, mineraId, otraMineraId, cargoId, otroCargoId, primero, segundo] =
    Array.from({ length: 7 }, () => randomUUID());
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  let prisma: PrismaService;
  let app: INestApplication;
  let ruta: string;
  const fecha = (dia: number, hora = 5) => new Date(Date.UTC(2026, 0, dia, hora));
  const filtros = 'mineraId=' + mineraId + '&cargoId=' + cargoId;

  function solicitud(endpoint: string, query: string, rol: RolUsuario = 'GERENCIA') {
    return fetch(ruta + endpoint + '?' + query, {
      headers: { authorization: 'Bearer ' + jwt.sign({ usuarioId: randomUUID(), rol }), connection: 'close' },
    });
  }

  async function fecharUltimoEvento(contextoId: string, registradoEn: Date) {
    const ultimo = await prisma.estadoContextoHistorial.findFirstOrThrow({
      where: { contextoId }, orderBy: { id: 'desc' },
    });
    await prisma.estadoContextoHistorial.update({ where: { id: ultimo.id }, data: { registradoEn } });
  }

  async function registrar(contextoId: string, avance: number, registradoEn: Date) {
    await prisma.trabajadorEstadoContexto.update({
      where: { id: contextoId },
      data: { porcentajeAvance: avance, es100Porciento: avance === 100, fechaAlcanzo100: avance === 100 ? registradoEn : null },
    });
    await fecharUltimoEvento(contextoId, registradoEn);
  }

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: url });
    const runtime = new PrismaService({ datasourceUrl: url });
    const original = runtime.withRlsContext.bind(runtime);
    jest.spyOn(runtime, 'withRlsContext').mockImplementation((actor, fn, opciones) => original(actor, async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SET LOCAL ROLE scrum22_pruebas_rls`;
      return fn(tx);
    }, opciones));
    await prisma.$executeRaw`CREATE ROLE scrum22_pruebas_rls NOLOGIN NOBYPASSRLS`;
    await prisma.$executeRaw`GRANT USAGE ON SCHEMA public TO scrum22_pruebas_rls`;
    await prisma.$executeRaw`GRANT SELECT ON ALL TABLES IN SCHEMA public TO scrum22_pruebas_rls`;

    const module = await Test.createTestingModule({
      imports: [PrismaModule, GerenciaModule],
      providers: [JwtStrategy, { provide: ConfigService, useValue: { get: () => secret } },
        { provide: APP_GUARD, useClass: JwtAuthGuard }],
    }).overrideProvider(PrismaService).useValue(runtime).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    ruta = (await app.getUrl()) + '/api/v1/reportes/';

    await prisma.empresa.create({ data: { id: empresaId, ruc: empresaId, razonSocial: 'Prueba' } });
    await prisma.minera.createMany({ data: [mineraId, otraMineraId].map(id => ({ id, nombre: id })) });
    await prisma.cargo.createMany({ data: [cargoId, otroCargoId].map(id => ({ id, nombre: id })) });
    await prisma.trabajador.createMany({ data: [primero, segundo].map(id => ({
      id, empresaId, dni: id, nombres: 'Prueba', apellidos: 'Reportes', fechaIngreso: fecha(1),
    })) });

    const [a, b, c] = await Promise.all([
      { trabajadorId: primero, mineraId, cargoId },
      { trabajadorId: primero, mineraId: otraMineraId, cargoId: otroCargoId },
      { trabajadorId: segundo, mineraId, cargoId },
    ].map(data => prisma.trabajadorEstadoContexto.create({ data })));
    for (const contexto of [a, b, c]) {
      await fecharUltimoEvento(contexto.id, fecha(2));
    }

    await registrar(a.id, 100, fecha(3));
    await registrar(b.id, 100, fecha(5));
    await registrar(a.id, 50, fecha(6, 4)); // Aún es el 5 de enero en Lima.
    await registrar(b.id, 50, fecha(7));
    await registrar(b.id, 100, fecha(8));
    await registrar(c.id, 100, fecha(11));

    await prisma.trabajadorEstadoContexto.update({
      where: { id: a.id }, data: { calculadoEn: new Date(), porcentajeAvance: 50 },
    });
    expect(await prisma.estadoContextoHistorial.count({ where: { contextoId: a.id } })).toBe(3);
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.trabajadorEstadoContexto.deleteMany({ where: { trabajador: { empresaId } } });
      await prisma.trabajador.deleteMany({ where: { empresaId } });
      await prisma.minera.deleteMany({ where: { id: { in: [mineraId, otraMineraId] } } });
      await prisma.cargo.deleteMany({ where: { id: { in: [cargoId, otroCargoId] } } });
      await prisma.empresa.deleteMany({ where: { id: empresaId } });
      await prisma.$executeRaw`DROP OWNED BY scrum22_pruebas_rls`;
      await prisma.$executeRaw`DROP ROLE scrum22_pruebas_rls`;
    } finally {
      await app?.close();
      await prisma.$disconnect();
    }
  });

  it('arrastra el estado anterior y cuenta a cada persona una vez al cierre de cada día', async () => {
    const res = await solicitud('personal-100-porciento', 'desde=2026-01-04&hasta=2026-01-08');
    expect(res.status).toBe(200);
    const datos: Awaited<ReturnType<GerenciaService['reportePersonal100']>> = await res.json();
    expect(datos.resumen).toEqual({
      totalTrabajadores: 2, totalContextos: 3, al100Porciento: 1, porcentaje100: 50, avancePromedio: 50,
    });
    expect(datos.tendenciaHistorica.map(punto => [punto.fecha, punto.porcentaje100, punto.avancePromedio])).toEqual([
      ['2026-01-04', 50, 33.3], ['2026-01-05', 50, 50], ['2026-01-06', 50, 50],
      ['2026-01-07', 0, 33.3], ['2026-01-08', 50, 50],
    ]);
    expect(datos.distribucionPorMinera).toHaveLength(2);
    expect(datos.distribucionPorCargo).toHaveLength(2);
    expect(datos.distribucionPorMineraYCargo).toHaveLength(2);
  });

  it('aplica minera y cargo y refleja la pérdida de habilitación', async () => {
    const res = await solicitud('personal-100-porciento', 'desde=2026-01-03&hasta=2026-01-05&' + filtros);
    expect(res.status).toBe(200);
    const datos: Awaited<ReturnType<GerenciaService['reportePersonal100']>> = await res.json();
    expect(datos.tendenciaHistorica.map(punto => punto.porcentaje100)).toEqual([50, 50, 0]);
    expect(datos.distribucionPorMinera[0]).toMatchObject({ mineraId, total: 2, al100: 0, porcentaje: 0 });
    expect(datos.distribucionPorCargo[0]).toMatchObject({ cargoId, total: 2, al100: 0, porcentaje: 0 });
  });

  it('calcula promedio, mediana y P90 de la primera habilitación conocida por contexto', async () => {
    const res = await solicitud('lead-time-habilitacion', 'desde=2026-01-03&hasta=2026-01-11');
    expect(res.status).toBe(200);
    const datos: Awaited<ReturnType<GerenciaService['reporteLeadTime']>> = await res.json();
    expect(datos).toMatchObject({ leadTimePromedioDias: 5.3, leadTimeMedianaDias: 4, leadTimeP90Dias: 8.8, muestra: 3 });
    expect(datos.serie.map(punto => [punto.fecha, punto.leadTimePromedioDias])).toEqual([
      ['2026-01-03', 2], ['2026-01-05', 4], ['2026-01-11', 10],
    ]);
    const filtrado = await solicitud('lead-time-habilitacion', 'desde=2026-01-04&hasta=2026-01-11&' + filtros);
    expect(await filtrado.json()).toMatchObject({ muestra: 1, leadTimePromedioDias: 10 });
    const par = await solicitud('lead-time-habilitacion', 'desde=2026-01-03&hasta=2026-01-11&' + filtros);
    expect(await par.json()).toMatchObject({ muestra: 2, leadTimeMedianaDias: 6, leadTimeP90Dias: 9.2 });
  });

  it('valida fechas, devuelve datos vacíos y protege las rutas y el historial', async () => {
    const vacio = await solicitud('personal-100-porciento', 'desde=2026-01-01&hasta=2026-01-01', 'SUPER_ADMIN');
    expect(vacio.status).toBe(200);
    expect(await vacio.json()).toMatchObject({ resumen: { totalTrabajadores: 0 }, tendenciaHistorica: [] });
    const sinMuestra = await solicitud('lead-time-habilitacion', 'mineraId=' + randomUUID());
    expect(await sinMuestra.json()).toMatchObject({ muestra: 0, serie: [] });
    expect((await solicitud('personal-100-porciento', 'desde=2026-02-30')).status).toBe(400);
    expect((await solicitud('lead-time-habilitacion', 'desde=2026-01-02&hasta=2026-01-01')).status).toBe(400);
    expect((await solicitud('lead-time-habilitacion', 'desde=2024-01-01&hasta=2026-01-01')).status).toBe(400);
    for (const endpoint of ['personal-100-porciento', 'lead-time-habilitacion']) {
      expect((await solicitud(endpoint, '', 'TRABAJADOR')).status).toBe(403);
    }
    const historialVisible = await prisma.withRlsContext({ rol: 'TRABAJADOR' }, async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SET LOCAL ROLE scrum22_pruebas_rls`;
      return tx.estadoContextoHistorial.count();
    });
    expect(historialVisible).toBe(0);
  });
});
