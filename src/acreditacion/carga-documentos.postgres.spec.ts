import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma, RolUsuario } from '@prisma/client';
import { JwtStrategy } from '../auth/jwt.strategy';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { StorageService } from '../common/storage/storage.service';
import { AvisosVencimientoService } from '../notificaciones/avisos-vencimiento.service';
import { NotificacionesConfig } from '../notificaciones/notificaciones.config';
import { PrismaService } from '../prisma/prisma.service';
import { AcreditacionController } from './acreditacion.controller';
import { AcreditacionService } from './acreditacion.service';
import { RecalculoScheduler } from './schedulers/recalculo.scheduler';
import { RecalculoEstadoService } from './services/recalculo-estado.service';

const url = process.env.SCRUM32_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('SCRUM-32 autorización de carga por HTTP y RLS', () => {
  const [empresaId, otraEmpresaId, titularId, ajenoId, inexistenteId, tipoId, documentoAjenoId] =
    Array.from({ length: 7 }, () => randomUUID());
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  const storage = {
    subirArchivoBase64: jest.fn(async () => 'pruebas/' + randomUUID() + '.pdf'),
    obtenerUrlFirmadaLectura: jest.fn().mockResolvedValue('https://example.test/prueba.pdf'),
  };
  const recalc = { recalcularTrabajador: jest.fn().mockResolvedValue(null) };
  let admin: PrismaService;
  let runtime: PrismaService;
  let app: INestApplication;
  let ruta: string;

  const actor = (rol: RolUsuario, empresa: string | null, trabajadorId: string | null = null): JwtPayload => ({
    usuarioId: randomUUID(), email: 'prueba@example.test', rol, empresaId: empresa, trabajadorId,
  });

  function solicitar(usuario: JwtPayload, trabajadorId: string) {
    return fetch(ruta, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + jwt.sign(usuario),
        'content-type': 'application/json',
        connection: 'close',
      },
      body: JSON.stringify({
        trabajadorId, documentoTipoId: tipoId, archivoBase64: 'JVBERi0xLjQK', fechaVencimiento: '2020-01-01',
      }),
    });
  }

  beforeAll(async () => {
    admin = new PrismaService({ datasourceUrl: url });
    runtime = new PrismaService({ datasourceUrl: url });
    await admin.$executeRaw`CREATE ROLE scrum32_pruebas_rls NOLOGIN NOSUPERUSER NOBYPASSRLS`;
    await admin.$executeRaw`GRANT USAGE ON SCHEMA public TO scrum32_pruebas_rls`;
    await admin.$executeRaw`GRANT SELECT ON trabajador, documento_tipo TO scrum32_pruebas_rls`;
    await admin.$executeRaw`GRANT SELECT, INSERT ON documento, notificacion_vencimiento TO scrum32_pruebas_rls`;
    const transaccion = runtime.withRlsContext.bind(runtime);
    jest.spyOn(runtime, 'withRlsContext').mockImplementation((usuario, fn, opciones) =>
      transaccion(usuario, async (tx: Prisma.TransactionClient) => {
        await tx.$executeRaw`SET LOCAL ROLE scrum32_pruebas_rls`;
        return fn(tx);
      }, opciones));

    await admin.empresa.createMany({ data: [empresaId, otraEmpresaId].map(id => ({ id, ruc: id, razonSocial: 'Prueba' })) });
    await admin.trabajador.createMany({ data: [
      { id: titularId, empresaId, nombres: 'Titular', apellidos: 'Prueba', dni: titularId, fechaIngreso: new Date('2020-01-01') },
      { id: ajenoId, empresaId: otraEmpresaId, nombres: 'Ajeno', apellidos: 'Prueba', dni: ajenoId, fechaIngreso: new Date('2020-01-01') },
    ] });
    await admin.documentoTipo.create({ data: { id: tipoId, nombre: 'Prueba SCRUM-32', categoria: 'LICENCIA' } });
    await admin.documento.create({ data: { id: documentoAjenoId, trabajadorId: ajenoId, documentoTipoId: tipoId, archivoUrl: 'prueba' } });

    const module = await Test.createTestingModule({
      controllers: [AcreditacionController],
      providers: [
        AcreditacionService,
        AvisosVencimientoService,
        JwtStrategy,
        { provide: PrismaService, useValue: runtime },
        { provide: StorageService, useValue: storage },
        { provide: RecalculoEstadoService, useValue: recalc },
        { provide: RecalculoScheduler, useValue: {} },
        { provide: NotificacionesConfig, useValue: { activaDesde: new Date('2000-01-01') } },
        { provide: ConfigService, useValue: { get: () => secret } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    ruta = (await app.getUrl()) + '/api/v1/documentos';
  }, 15_000);

  beforeEach(() => {
    storage.subirArchivoBase64.mockClear();
    recalc.recalcularTrabajador.mockClear();
  });

  afterAll(async () => {
    try {
      await app?.close();
      if (!admin) return;
      await admin.documento.deleteMany({ where: { documentoTipoId: tipoId } });
      await admin.documentoTipo.deleteMany({ where: { id: tipoId } });
      await admin.trabajador.deleteMany({ where: { id: { in: [titularId, ajenoId] } } });
      await admin.empresa.deleteMany({ where: { id: { in: [empresaId, otraEmpresaId] } } });
      await admin.$executeRaw`DROP OWNED BY scrum32_pruebas_rls`;
      await admin.$executeRaw`DROP ROLE scrum32_pruebas_rls`;
    } finally {
      await admin?.$disconnect();
      await runtime?.$disconnect();
    }
  });

  it.each([
    ['TRABAJADOR', empresaId, titularId, titularId],
    ['RRHH', empresaId, null, titularId],
    ['OPERACIONES', empresaId, null, titularId],
    ['SUPER_ADMIN', null, null, ajenoId],
  ] as const)('permite la carga dentro del ámbito de %s y crea su alerta', async (rol, empresa, id, expediente) => {
    const usuario = actor(rol, empresa, id);
    const respuesta = await solicitar(usuario, expediente);
    const resultado = await respuesta.json();
    expect({ status: respuesta.status, estado: resultado.estadoSemaforo }).toEqual({ status: 201, estado: 'ROJO' });
    expect(storage.subirArchivoBase64).toHaveBeenCalledTimes(1);
    expect(recalc.recalcularTrabajador).toHaveBeenCalledWith(expediente);
    await expect(admin.documento.findUnique({
      where: { id: resultado.id }, include: { notificaciones: true },
    })).resolves.toMatchObject({
      trabajadorId: expediente, subidoPor: usuario.usuarioId,
      notificaciones: [{ trabajadorId: expediente, estado: 'ROJO' }],
    });
  });

  it.each([
    ['TRABAJADOR', empresaId, titularId, ajenoId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['TRABAJADOR', empresaId, inexistenteId, inexistenteId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
    ['RRHH', empresaId, null, ajenoId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['RRHH', null, null, titularId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['OPERACIONES', empresaId, null, ajenoId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['OPERACIONES', null, null, titularId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['GERENCIA', empresaId, null, titularId, 403, 'ROL_NO_AUTORIZADO'],
    ['SUPER_ADMIN', null, null, inexistenteId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
    ['RRHH', empresaId, null, inexistenteId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
  ] as const)('rechaza la carga de %s fuera de ámbito o sin expediente [caso %#]', async (rol, empresa, id, expediente, status, code) => {
    const respuesta = await solicitar(actor(rol, empresa, id), expediente);
    expect(respuesta.status).toBe(status);
    expect(await respuesta.json()).toMatchObject({ error: { code } });
    expect(storage.subirArchivoBase64).not.toHaveBeenCalled();
    expect(recalc.recalcularTrabajador).not.toHaveBeenCalled();
  });

  it.each(['RRHH', 'OPERACIONES', 'TRABAJADOR', 'GERENCIA'] as const)(
    'RLS deniega un alta directa fuera del ámbito de %s, incluido el aviso',
    async (rol) => {
      const usuario = actor(rol, empresaId, titularId);
      const insertarDocumento = (tx: Prisma.TransactionClient) => tx.$executeRaw`
        INSERT INTO documento (id, trabajador_id, documento_tipo_id, archivo_url)
        VALUES (${randomUUID()}, ${ajenoId}, ${tipoId}, 'prueba')
      `;
      const insertarAviso = (tx: Prisma.TransactionClient) => tx.$executeRaw`
        INSERT INTO notificacion_vencimiento (id, documento_id, trabajador_id, estado, documento_tipo)
        VALUES (${randomUUID()}, ${documentoAjenoId}, ${ajenoId}, 'ROJO', 'prueba')
      `;
      for (const insertar of [insertarDocumento, insertarAviso]) {
        await expect(runtime.withRlsContext(usuario, insertar)).rejects.toMatchObject({
          code: 'P2010', meta: { code: '42501' },
        });
      }
    },
  );
});
