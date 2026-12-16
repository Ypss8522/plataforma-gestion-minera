import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { MobileController } from '../mobile/mobile.controller';
import { MobileService } from '../mobile/mobile.service';
import { PrismaService } from '../prisma/prisma.service';
import { TrabajadoresController } from '../acreditacion/trabajadores/trabajadores.controller';
import { TrabajadoresService } from '../acreditacion/trabajadores/trabajadores.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CuentasTrabajadoresController } from './cuentas-trabajadores.controller';
import { CuentasTrabajadoresService } from './cuentas-trabajadores.service';
import { JwtStrategy } from './jwt.strategy';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

suite('Sesiones y acceso de trabajadores por HTTP', () => {
  const [empresaId, otraEmpresa, titular, otroTitular, rrhh, emailId] = Array.from({ length: 6 }, () => randomUUID());
  const dnis = Array.from({ length: 4 }, (_, i) => String(11000000 + i));
  const correo = emailId + '@example.test';
  const secreto = randomUUID();
  const jwt = new JwtService({ secret: secreto, signOptions: { algorithm: 'HS256', expiresIn: '8h' } });
  const rutaCuenta = 'trabajadores/' + titular + '/cuenta';
  const clave = 'clave original de prueba';
  const nuevaClave = 'otra clave de prueba';
  let admin: PrismaService;
  let runtime: PrismaService;
  let api: INestApplication;
  let base: string;
  let tokenRrhh: string;

  async function pedir(ruta: string, { token, body, method }: { token?: string; body?: unknown; method?: string } = {}) {
    const esFormulario = body instanceof FormData;
    return fetch(base + ruta, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        connection: 'close',
        ...(token && { authorization: 'Bearer ' + token }),
        ...(body !== undefined && !esFormulario && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : esFormulario ? body : JSON.stringify(body),
    });
  }

  async function ingresar(email: string, password: string) {
    const res = await pedir('auth/login', { body: { email, password } });
    expect(res.status).toBe(200);
    return (await res.json()).accessToken as string;
  }

  beforeAll(async () => {
    admin = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });
    await admin.empresa.createMany({ data: [empresaId, otraEmpresa].map(id => ({ id, razonSocial: 'Prueba', ruc: id })) });
    await admin.trabajador.createMany({
      data: [
        { id: titular, empresaId, dni: dnis[0] },
        { id: otroTitular, empresaId: otraEmpresa, dni: dnis[1] },
      ].map(data => ({ ...data, nombres: 'Rosa María', apellidos: 'Prueba', fechaIngreso: new Date('2020-01-01') })),
    });
    await admin.usuario.create({
      data: { id: rrhh, email: correo, rol: 'RRHH', empresaId, passwordHash: await bcrypt.hash(clave, 4) },
    });
    const modulo = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }])],
      controllers: [AuthController, CuentasTrabajadoresController, MobileController, TrabajadoresController],
      providers: [
        AuthService, CuentasTrabajadoresService, MobileService, TrabajadoresService, JwtStrategy,
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: { get: () => secreto } },
        { provide: PrismaService, useValue: runtime },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    api = modulo.createNestApplication();
    api.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await api.listen(0, '127.0.0.1');
    base = (await api.getUrl()) + '/api/v1/';
    tokenRrhh = await ingresar(correo, clave);
  });

  afterAll(async () => {
    try {
      await api?.close();
      if (!admin) return;
      const empresas = { in: [empresaId, otraEmpresa] };
      const cuentas = await admin.usuario.findMany({ where: { empresaId: empresas }, select: { id: true } });
      await admin.auditoriaLog.deleteMany({ where: { usuarioId: { in: cuentas.map(cuenta => cuenta.id) } } });
      await admin.usuario.deleteMany({ where: { empresaId: empresas } });
      await admin.trabajador.deleteMany({ where: { empresaId: empresas } });
      await admin.empresa.deleteMany({ where: { id: empresas } });
    } finally {
      await runtime?.$disconnect();
      await admin?.$disconnect();
    }
  });

  it('rechaza algoritmos distintos, JWT anteriores y cuentas desactivadas incluso tras reactivarlas', async () => {
    const ruta = 'trabajadores/' + titular;
    expect((await pedir(ruta, { token: tokenRrhh })).status).toBe(200);
    const otroAlgoritmo = jwt.sign({ usuarioId: rrhh, versionSesion: 0 }, { algorithm: 'HS384' });
    expect((await pedir(ruta, { token: otroAlgoritmo })).status).toBe(401);
    expect((await pedir(ruta, { token: jwt.sign({ usuarioId: rrhh }) })).status).toBe(401);
    await admin.usuario.update({ where: { id: rrhh }, data: { activo: false } });
    expect((await pedir(ruta, { token: tokenRrhh })).status).toBe(401);
    await admin.usuario.update({ where: { id: rrhh }, data: { activo: true } });
    expect((await pedir(ruta, { token: tokenRrhh })).status).toBe(401);
    tokenRrhh = await ingresar(correo, clave);
  });

  it('aprovisiona, activa y recupera una cuenta sin correo sin divulgar el DNI', async () => {
    const fuera = await pedir('trabajadores/' + otroTitular + '/cuenta', {
      token: tokenRrhh, body: { correoAcceso: 'sin-correo' },
    });
    expect(fuera.status).toBe(404);
    const alta = await pedir(rutaCuenta, { token: tokenRrhh, body: { correoAcceso: 'sin-correo' } });
    expect(alta.status).toBe(201);
    expect(alta.headers.get('cache-control')).toBe('no-store');
    const { codigo, usuario } = await alta.json();
    expect(usuario).toMatch(/^trab-[0-9a-f]{10}$/);
    const cuenta = await admin.usuario.findUniqueOrThrow({ where: { trabajadorId: titular } });
    expect(cuenta.accesoHash).toBeTruthy();
    expect(cuenta.accesoHash).not.toBe(codigo);
    expect((await pedir('auth/login', { body: { email: usuario, password: clave } })).status).toBe(401);
    const activar = (codigo: string, password: string) => pedir('auth/acceso-trabajador', { body: { codigo, password } });
    const simultaneas = await Promise.all([activar(codigo, clave), activar(codigo, clave)]);
    expect(simultaneas.map(res => res.status).sort()).toEqual([204, 400]);
    const inicial = await ingresar(usuario, clave);
    const estado = await pedir('mobile/mi-estado', { token: inicial });
    expect(estado.status).toBe(200);
    expect(await estado.json()).toEqual({ trabajador: { nombres: 'Rosa' }, contextos: [], documentos: [] });

    const recuperar = () => pedir(rutaCuenta + '/recuperar', { token: tokenRrhh, method: 'POST' });
    const vencido = await (await recuperar()).json();
    await admin.usuario.update({ where: { id: cuenta.id }, data: { accesoVence: new Date(0) } });
    const respuestaVencido = await activar(vencido.codigo, nuevaClave);
    const invalido = await activar('codigo-desconocido', nuevaClave);
    expect(respuestaVencido.status).toBe(400);
    expect(await respuestaVencido.json()).toEqual(await invalido.json());
    const recuperado = await (await recuperar()).json();
    expect((await activar(recuperado.codigo, nuevaClave)).status).toBe(204);
    expect((await activar(recuperado.codigo, nuevaClave)).status).toBe(429);
    expect((await pedir('mobile/mi-estado', { token: inicial })).status).toBe(401);
    const nuevaSesion = await ingresar(usuario, nuevaClave);
    expect((await pedir('mobile/mi-estado', { token: nuevaSesion })).status).toBe(200);

    const baja = await pedir('trabajadores/' + titular, { token: tokenRrhh, method: 'DELETE' });
    expect(baja.status).toBe(204);
    expect((await pedir('mobile/mi-estado', { token: nuevaSesion })).status).toBe(401);
    const eventos = await admin.auditoriaLog.findMany({ where: { entidadId: cuenta.id } });
    expect(eventos.map(evento => evento.accion)).toEqual(expect.arrayContaining(['CREAR_ACCESO', 'RECUPERAR_ACCESO', 'CLAVE_ESTABLECIDA']));
    expect(JSON.stringify(eventos)).not.toContain(recuperado.codigo);
    expect(JSON.stringify(eventos)).not.toContain(usuario);
  }, 15_000);

  it('la carga masiva solo emite códigos en la confirmación y mantiene las altas sin correoAcceso', async () => {
    function adjuntar() {
      const form = new FormData();
      form.set('empresaId', empresaId);
      const csv = 'dni,nombres,apellidos,fechaIngreso,correoAcceso\n'
        + dnis[2] + ',Rosa,Carga,2020-01-01,sin-correo\n'
        + dnis[3] + ',Luis,Carga,2020-01-01,\n';
      form.set('archivo', new Blob([csv], { type: 'text/csv' }), 'lote.csv');
      return form;
    }
    const vistaPrevia = await pedir('trabajadores/importar?dryRun=true', { body: adjuntar(), token: tokenRrhh });
    expect(vistaPrevia.status).toBe(200);
    expect(await vistaPrevia.json()).toMatchObject({ creadas: 0, validas: 2 });
    const importar = await pedir('trabajadores/importar', { body: adjuntar(), token: tokenRrhh });
    expect(importar.status).toBe(200);
    expect(await importar.json()).toMatchObject({
      creadas: 2, accesos: [{ fila: 2, usuario: expect.stringMatching(/^trab-/), codigo: expect.any(String) }],
    });
    expect(await admin.usuario.count({ where: { empresaId, rol: 'TRABAJADOR', trabajador: { dni: { in: dnis.slice(2) } } } })).toBe(1);
  });
});
