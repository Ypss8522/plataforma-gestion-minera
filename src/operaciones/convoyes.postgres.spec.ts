import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { RolUsuario } from '@prisma/client';
import type { JwtPayload } from '../common/decorators/current-user.decorator';
import { JwtStrategy } from '../auth/jwt.strategy';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { OperacionesModule } from './operaciones.module';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

suite('Convoyes por HTTP con PostgreSQL y JWT', () => {
  const mineraId = randomUUID();
  const empresaId = randomUUID();
  const cargoId = randomUUID();
  const tipoId = randomUUID();
  const codigo = randomUUID();
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  let prisma: PrismaService;
  let runtime: PrismaService;
  let app: INestApplication;
  let ruta: string;
  let convoyId: string;

  function solicitud(metodo: string, sufijo = '', datos?: object, rol: RolUsuario = 'OPERACIONES') {
    return fetch(ruta + sufijo, {
      method: metodo,
      headers: {
        authorization: 'Bearer ' + jwt.sign({ usuarioId: randomUUID(), rol, empresaId }),
        'content-type': 'application/json',
        connection: 'close',
      },
      body: datos && JSON.stringify(datos),
    });
  }

  function fecha(dias: number) {
    const dia = new Date();
    dia.setUTCHours(0, 0, 0, 0);
    dia.setUTCDate(dia.getUTCDate() + dias);
    return dia;
  }

  async function trabajador(vencimientos: number[], conCargo = true) {
    const id = randomUUID();
    await prisma.trabajador.create({ data: {
      id, empresaId, nombres: 'Caso', apellidos: 'Sintético', dni: id, fechaIngreso: fecha(-100),
      estadosContexto: conCargo ? { create: { mineraId, cargoId, es100Porciento: true } } : undefined,
      documentos: { create: vencimientos.map(dias => ({
        documentoTipoId: tipoId, fechaVencimiento: fecha(dias), archivoUrl: 'prueba', estadoSemaforo: 'VERDE',
      })) },
    } });
    return id;
  }

  beforeAll(async () => {
    // Esta suite usa actores ficticios y verifica los permisos posteriores a la validación de sesión.
    jest.spyOn(JwtStrategy.prototype, 'validate').mockImplementation(async (actor) => actor as JwtPayload);
    prisma = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });
    const modulo = await Test.createTestingModule({
      imports: [PrismaModule, OperacionesModule],
      providers: [JwtStrategy, { provide: ConfigService, useValue: { get: () => secret } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard }],
    }).overrideProvider(PrismaService).useValue(runtime).compile();
    app = modulo.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    ruta = (await app.getUrl()) + '/api/v1/convoyes';
    await prisma.empresa.create({ data: { id: empresaId, ruc: empresaId, razonSocial: 'Prueba' } });
    await prisma.minera.create({ data: { id: mineraId, nombre: mineraId } });
    await prisma.empresaMinera.create({ data: { empresaId, mineraId } });
    await prisma.cargo.create({ data: { id: cargoId, nombre: cargoId } });
    await prisma.documentoTipo.create({ data: { id: tipoId, nombre: 'Licencia', categoria: 'LICENCIA' } });
    await prisma.matrizRequisito.create({ data: { mineraId, cargoId, documentoTipoId: tipoId, vigenteDesde: fecha(-100) } });
    const alta = await solicitud('POST', '', { codigo, mineraId });
    expect(alta.status).toBe(201);
    convoyId = (await alta.json()).id;
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    try {
      await prisma.$transaction([
        prisma.convoyMiembro.deleteMany({ where: { convoy: { mineraId } } }),
        prisma.convoy.deleteMany({ where: { mineraId } }),
        prisma.documento.deleteMany({ where: { trabajador: { empresaId } } }),
        prisma.trabajadorEstadoContexto.deleteMany({ where: { mineraId } }),
        prisma.trabajador.deleteMany({ where: { empresaId } }),
        prisma.matrizRequisito.deleteMany({ where: { mineraId } }),
        prisma.documentoTipo.deleteMany({ where: { id: tipoId } }),
        prisma.cargo.deleteMany({ where: { id: cargoId } }),
        prisma.empresaMinera.deleteMany({ where: { mineraId } }),
        prisma.minera.deleteMany({ where: { id: mineraId } }),
        prisma.empresa.deleteMany({ where: { id: empresaId } }),
      ]);
    } finally {
      await app?.close();
      await prisma.$disconnect();
      await runtime?.$disconnect();
    }
  });

  it.each(['OPERACIONES', 'GERENCIA', 'SUPER_ADMIN'] as const)('permite listar como %s', async rol => {
    const respuesta = await solicitud('GET', '', undefined, rol);
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toContainEqual(expect.objectContaining({ id: convoyId, codigo, mineraId }));
  });

  it.each(['RRHH', 'TRABAJADOR'] as const)('devuelve 403 en las cinco rutas para %s', async rol => {
    const miembros = '/' + convoyId + '/miembros';
    for (const [metodo, sufijo] of [['GET', ''], ['POST', ''], ['GET', miembros], ['POST', miembros], ['DELETE', miembros + '/' + randomUUID()]]) {
      expect((await solicitud(metodo, sufijo, undefined, rol)).status).toBe(403);
    }
  });

  it.each([[-1, 'ROJO'], [12, 'AMARILLO'], [30, 'AMARILLO']] as const)(
    'rechaza el vencimiento a %i días aunque el estado guardado sea verde', async (dias, estado) => {
      const trabajadorId = await trabajador([dias]);
      const respuesta = await solicitud('POST', '/' + convoyId + '/miembros', { trabajadorId });
      expect(respuesta.status).toBe(409);
      expect((await respuesta.json()).error).toMatchObject({ code: 'ESCOLTA_NO_HABILITADO', detalle: {
        documentosProblematicos: [{ documentoTipoId: tipoId, estado, fechaVencimiento: fecha(dias).toISOString() }],
      } });
      expect(await prisma.convoyMiembro.count({ where: { convoyId, trabajadorId } })).toBe(0);
    });

  it('informa el faltante con fecha null y rechaza el override incluso para SUPER_ADMIN', async () => {
    const trabajadorId = await trabajador([]);
    const miembros = '/' + convoyId + '/miembros';
    const respuesta = await solicitud('POST', miembros, { trabajadorId }, 'SUPER_ADMIN');
    expect(respuesta.status).toBe(409);
    expect((await respuesta.json()).error.detalle.documentosProblematicos).toEqual([
      { documentoTipoId: tipoId, documentoTipo: 'Licencia', estado: 'FALTANTE', fechaVencimiento: null },
    ]);
    expect((await solicitud('POST', miembros, { trabajadorId, forzarOverride: true }, 'SUPER_ADMIN')).status).toBe(400);
    expect(await prisma.convoyMiembro.count({ where: { convoyId, trabajadorId } })).toBe(0);
  });

  it('rechaza al trabajador sin cargo', async () => {
    const trabajadorId = await trabajador([31], false);
    const respuesta = await solicitud('POST', '/' + convoyId + '/miembros', { trabajadorId });
    expect(respuesta.status).toBe(409);
    expect((await respuesta.json()).error.code).toBe('CARGO_NO_DETERMINADO');
  });

  it.each([{ caso: 'verde', dias: [31] }, { caso: 'renovación', dias: [-2, 31] }])(
    'asigna una sola vez con $caso, lista y quita el miembro', async ({ dias }) => {
      const trabajadorId = await trabajador(dias);
      const miembros = '/' + convoyId + '/miembros';
      const altas = await Promise.all([solicitud('POST', miembros, { trabajadorId }), solicitud('POST', miembros, { trabajadorId })]);
      expect(altas.map(r => r.status).sort()).toEqual([201, 409]);
      const listado = await solicitud('GET', miembros);
      expect(await listado.json()).toContainEqual(expect.objectContaining({ convoyId, trabajadorId }));
      expect((await solicitud('DELETE', miembros + '/' + trabajadorId)).status).toBe(204);
      expect((await solicitud('DELETE', miembros + '/' + trabajadorId)).status).toBe(404);
    });
});
