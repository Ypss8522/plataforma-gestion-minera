import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { RolUsuario } from '@prisma/client';
import { TrabajadoresController } from '../acreditacion/trabajadores/trabajadores.controller';
import { TrabajadoresService } from '../acreditacion/trabajadores/trabajadores.service';
import type { JwtPayload } from '../common/decorators/current-user.decorator';
import { JwtStrategy } from '../auth/jwt.strategy';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { GerenciaModule } from '../gerencia/gerencia.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { OperacionesModule } from './operaciones.module';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

suite('SCRUM-35 aislamiento empresarial por HTTP y RLS', () => {
  const [a, b, minera, exclusiva, cargo, trabajadorA, trabajadorB, frenteA, frenteB, convoyB] =
    Array.from({ length: 10 }, () => randomUUID());
  const sufijo = 'Prueba' + randomUUID().slice(0, 8);
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  let admin: PrismaService;
  let runtime: PrismaService;
  let app: INestApplication;
  let base: string;

  function enviar(rol: RolUsuario, empresaId: string | null, ruta: string, method = 'GET', payload?: unknown) {
    const headers: Record<string, string> = {
      authorization: 'Bearer ' + jwt.sign({ usuarioId: randomUUID(), rol, empresaId }),
      connection: 'close',
    };
    if (payload instanceof FormData) return fetch(base + ruta, { method, headers, body: payload });
    if (payload !== undefined) headers['content-type'] = 'application/json';
    return fetch(base + ruta, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  }

  beforeAll(async () => {
    // Esta suite usa actores ficticios y verifica los permisos posteriores a la validación de sesión.
    jest.spyOn(JwtStrategy.prototype, 'validate').mockImplementation(async (actor) => actor as JwtPayload);
    admin = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });
    await admin.empresa.createMany({ data: [a, b].map(id => ({ id, ruc: id, razonSocial: id })) });
    await admin.minera.createMany({ data: [minera, exclusiva].map(id => ({ id, nombre: id })) });
    await admin.empresaMinera.createMany({ data: [
      { mineraId: minera, empresaId: a }, { mineraId: minera, empresaId: b }, { mineraId: exclusiva, empresaId: b },
    ] });
    await admin.cargo.create({ data: { id: cargo, nombre: cargo } });
    await admin.trabajador.createMany({ data: [
      { id: trabajadorA, empresaId: a, nombres: 'Ana', apellidos: sufijo, dni: trabajadorA, fechaIngreso: new Date('2020-01-01') },
      { id: trabajadorB, empresaId: b, nombres: 'Berta', apellidos: sufijo, dni: trabajadorB, fechaIngreso: new Date('2020-01-01') },
    ] });
    await admin.trabajadorEstadoContexto.createMany({ data: [
      { trabajadorId: trabajadorA, mineraId: minera, cargoId: cargo, es100Porciento: true, porcentajeAvance: 100 },
      { trabajadorId: trabajadorB, mineraId: minera, cargoId: cargo },
    ] });
    await admin.frenteTrabajo.createMany({ data: [
      { id: frenteA, nombre: 'Frente A', empresaId: a, mineraId: minera, fechaInicio: new Date('2020-01-01') },
      { id: frenteB, nombre: 'Frente B', empresaId: b, mineraId: minera, fechaInicio: new Date('2020-01-01') },
    ] });
    await admin.convoy.create({ data: { id: convoyB, codigo: sufijo, mineraId: minera, empresaId: b } });

    const modulo = await Test.createTestingModule({
      imports: [PrismaModule, OperacionesModule, GerenciaModule],
      controllers: [TrabajadoresController],
      providers: [TrabajadoresService, JwtStrategy, { provide: ConfigService, useValue: { get: () => secret } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard }],
    }).overrideProvider(PrismaService).useValue(runtime).compile();
    app = modulo.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()) + '/api/v1';
  }, 15_000);

  afterAll(async () => {
    jest.restoreAllMocks();
    try {
      await app?.close();
      if (!admin) return;
      await admin.frenteTrabajo.deleteMany({ where: { mineraId: { in: [minera, exclusiva] } } });
      await admin.convoy.deleteMany({ where: { mineraId: { in: [minera, exclusiva] } } });
      await admin.trabajadorEstadoContexto.deleteMany({ where: { mineraId: minera } });
      await admin.trabajador.deleteMany({ where: { empresaId: { in: [a, b] } } });
      await admin.empresaMinera.deleteMany({ where: { empresaId: { in: [a, b] } } });
      await admin.minera.deleteMany({ where: { id: { in: [minera, exclusiva] } } });
      await admin.empresa.deleteMany({ where: { id: { in: [a, b] } } });
      await admin.cargo.deleteMany({ where: { id: cargo } });
    } finally {
      await runtime?.$disconnect();
      await admin?.$disconnect();
    }
  });

  it('RR. HH. solo obtiene y modifica trabajadores de su empresa', async () => {
    const lista = await enviar('RRHH', a, '/trabajadores');
    expect((await lista.json()).trabajadores.map(({ id }: { id: string }) => id)).toEqual([trabajadorA]);
    const busqueda = await enviar('RRHH', a, '/trabajadores/buscar?apellido=' + sufijo);
    expect((await busqueda.json()).trabajadores.map(({ id }: { id: string }) => id)).toEqual([trabajadorA]);
    expect((await enviar('RRHH', a, '/trabajadores/' + trabajadorA, 'PATCH', { nombres: 'Ana nueva' })).status).toBe(200);
    for (const metodo of ['GET', 'PATCH', 'DELETE']) {
      expect((await enviar('RRHH', a, '/trabajadores/' + trabajadorB, metodo, metodo === 'PATCH' ? { nombres: 'Cambio' } : undefined)).status).toBe(404);
    }
    expect((await enviar('SUPER_ADMIN', null, '/trabajadores/' + trabajadorB)).status).toBe(200);
  });

  it('rechaza el alta y la importación en otra empresa', async () => {
    const datos = { empresaId: b, nombres: 'Prueba', apellidos: 'Prueba', dni: '12345678', fechaIngreso: '2020-01-01' };
    expect((await enviar('RRHH', a, '/trabajadores', 'POST', datos)).status).toBe(403);
    const form = new FormData();
    form.set('empresaId', b);
    form.set('archivo', new Blob(['prueba'], { type: 'text/csv' }), 'prueba.csv');
    expect((await enviar('RRHH', a, '/trabajadores/importar', 'POST', form)).status).toBe(403);
  });

  it('aísla frentes, requerimientos y asignaciones entre empresas de la misma minera', async () => {
    const ruta = '/frentes-trabajo';
    const frentes = await enviar('OPERACIONES', a, ruta + '?mineraId=' + minera);
    expect((await frentes.json()).map(({ id }: { id: string }) => id)).toEqual([frenteA]);
    expect((await enviar('OPERACIONES', a, ruta + '/' + frenteB + '/requerimientos')).status).toBe(404);
    expect((await enviar('OPERACIONES', a, ruta + '/' + frenteB, 'PATCH', { nombre: 'Cambio' })).status).toBe(404);
    expect((await enviar('OPERACIONES', a, ruta + '/' + frenteA + '/miembros', 'POST', {
      trabajadorId: trabajadorB, rolEnFrente: 'AYUDANTE', tipoAsignacion: 'FIJO', forzarOverride: true, overrideMotivo: 'Prueba',
    })).status).toBe(404);
    expect((await enviar('OPERACIONES', a, ruta, 'POST', {
      nombre: 'Prueba', mineraId: exclusiva, fechaInicio: '2020-01-01',
    })).status).toBe(403);
    expect((await enviar('SUPER_ADMIN', null, ruta, 'POST', {
      nombre: 'Prueba', mineraId: minera, empresaId: b, fechaInicio: '2020-01-01',
    })).status).toBe(201);
  });

  it('aísla convoyes y admite el mismo código en dos empresas', async () => {
    const ruta = '/convoyes';
    expect((await enviar('OPERACIONES', a, ruta + '/' + convoyB + '/miembros')).status).toBe(404);
    expect((await enviar('OPERACIONES', a, ruta, 'POST', { codigo: sufijo, mineraId: exclusiva })).status).toBe(403);
    const alta = await enviar('OPERACIONES', a, ruta, 'POST', { codigo: sufijo, mineraId: minera });
    expect(alta.status).toBe(201);
    expect((await alta.json()).empresaId).toBe(a);
    expect((await enviar('OPERACIONES', a, ruta, 'POST', { codigo: sufijo, mineraId: minera })).status).toBe(409);
  });

  it('Gerencia ve el avance de su empresa y Superadministración obtiene el consolidado', async () => {
    const ruta = '/reportes/personal-100-porciento?mineraId=' + minera;
    const propio = await enviar('GERENCIA', a, ruta);
    expect((await propio.json()).resumen).toMatchObject({ totalTrabajadores: 1, al100Porciento: 1 });
    const total = await enviar('SUPER_ADMIN', null, ruta);
    expect((await total.json()).resumen).toMatchObject({ totalTrabajadores: 2, al100Porciento: 1 });
  });
});
