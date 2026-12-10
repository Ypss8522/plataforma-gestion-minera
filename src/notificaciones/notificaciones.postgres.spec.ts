import { NotificacionesInternasController } from '../acreditacion/notificaciones-internas.controller';
import { RecalculoScheduler } from '../acreditacion/schedulers/recalculo.scheduler';
import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { RecalculoEstadoService } from '../acreditacion/services/recalculo-estado.service';
import { JwtStrategy } from '../auth/jwt.strategy';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { MobileModule } from '../mobile/mobile.module';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AvisosVencimientoService } from './avisos-vencimiento.service';
import { CorreosNotificacionesService } from './correos-notificaciones.service';
import { CONTEXTO_NOTIFICACIONES, NotificacionesConfig } from './notificaciones.config';

const url = process.env.SCRUM23_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('SCRUM-23 HTTP, RLS y PostgreSQL', () => {
  const empresaId = randomUUID();
  const otraEmpresaId = randomUUID();
  const tipoId = randomUUID();
  const usuarioId = randomUUID();
  const rrhhId = randomUUID();
  const cuentasCuota = Array.from({ length: 100 }, () => randomUUID());
  const otroRrhhId = randomUUID();
  const secret = randomUUID();
  const config = new NotificacionesConfig(new ConfigService({
    NOTIFICACIONES_ACTIVAS_DESDE: '2026-12-01T00:00:00Z',
    NOTIFICACIONES_CRON_SECRET: randomUUID(), RESEND_API_KEY: 'solo-prueba', RESEND_FROM: 'minera@example.test',
  }));
  const jwt = new JwtService({ secret });
  const mineraId = randomUUID();
  const cargoId = randomUUID();
  const trabajadorId = randomUUID();
  const otroTrabajadorId = randomUUID();
  const roja = randomUUID();
  const amarilla = randomUUID();
  const primeraCarga = randomUUID();
  const historica = randomUUID();
  const hoy = new Date('2026-12-06T13:00:00Z');
  let prisma: PrismaService;
  let restringido: PrismaService;
  let correos: CorreosNotificacionesService;
  let avisos: AvisosVencimientoService;
  let recalc: RecalculoEstadoService;
  let app: INestApplication;
  let ruta: string;
  let rutaInterna: string;
  const encolar = jest.fn().mockResolvedValue({ estado: 'ENCOLADO' });

  function solicitud(trabajador: string, path = '', method = 'GET', rol = 'TRABAJADOR') {
    return fetch(ruta + path, { method, headers: {
      authorization: 'Bearer ' + jwt.sign({ usuarioId, rol, trabajadorId: trabajador }),
      connection: 'close',
    } });
  }

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: url });
    restringido = new PrismaService({ datasourceUrl: url });
    const original = restringido.withRlsContext.bind(restringido);
    jest.spyOn(restringido, 'withRlsContext').mockImplementation((actor, fn, opciones) => original(actor, async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SET LOCAL ROLE scrum23_pruebas_rls`;
      return fn(tx);
    }, opciones));
    await prisma.$executeRaw`CREATE ROLE scrum23_pruebas_rls NOLOGIN NOBYPASSRLS`;
    await prisma.$executeRaw`GRANT USAGE ON SCHEMA public TO scrum23_pruebas_rls`;
    await prisma.$executeRaw`GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO scrum23_pruebas_rls`;
    const modulo = await Test.createTestingModule({
      imports: [PrismaModule, MobileModule, ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }])],
      controllers: [NotificacionesInternasController],
      providers: [
        { provide: NotificacionesConfig, useValue: config },
        { provide: RecalculoScheduler, useValue: { encolarRecalculoDiario: encolar } },
        JwtStrategy, { provide: ConfigService, useValue: { get: () => secret } },
        { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: JwtAuthGuard }],
    }).overrideProvider(PrismaService).useValue(restringido).compile();
    app = modulo.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    const baseUrl = await app.getUrl();
    ruta = baseUrl + '/api/v1/mobile/mis-notificaciones';
    rutaInterna = baseUrl + '/api/v1/interno/notificaciones/ejecutar';
    await prisma.empresa.createMany({ data: [empresaId, otraEmpresaId].map(id => ({ id, ruc: id, razonSocial: 'Prueba' })) });
    await prisma.trabajador.createMany({ data: [
      { id: trabajadorId, empresaId, nombres: 'Titular', apellidos: 'Prueba', dni: trabajadorId, fechaIngreso: hoy },
      { id: otroTrabajadorId, empresaId: otraEmpresaId, nombres: 'Otro', apellidos: 'Prueba', dni: otroTrabajadorId, fechaIngreso: hoy },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: usuarioId, email: 'trab-' + usuarioId + '@example.test', passwordHash: 'prueba', rol: 'TRABAJADOR', empresaId, trabajadorId },
      { id: rrhhId, email: 'rrhh-' + rrhhId + '@example.test', passwordHash: 'prueba', rol: 'RRHH', empresaId },
      { id: otroRrhhId, email: 'rrhh-' + otroRrhhId + '@example.test', passwordHash: 'prueba', rol: 'RRHH', empresaId: otraEmpresaId },
    ] });
    const tipo = await prisma.documentoTipo.create({ data: { id: tipoId, nombre: 'Licencia', categoria: 'LICENCIA' } });
    await prisma.minera.create({ data: { id: mineraId, nombre: mineraId } });
    await prisma.cargo.create({ data: { id: cargoId, nombre: cargoId } });
    await prisma.empresaMinera.createMany({ data: [empresaId, otraEmpresaId].map(id => ({ empresaId: id, mineraId })) });
    await prisma.matrizRequisito.create({ data: { mineraId, cargoId, documentoTipoId: tipoId, vigenteDesde: new Date('2026-01-01') } });
    const base = { trabajadorId, documentoTipoId: tipoId, archivoUrl: 'ficticio', createdAt: new Date('2026-12-02T12:00:00Z') };
    await prisma.documento.createMany({ data: [
      { ...base, id: roja, fechaVencimiento: new Date('2026-12-04T12:00:00Z'), estadoSemaforo: 'VERDE' },
      { ...base, id: amarilla, fechaVencimiento: new Date('2026-12-18T12:00:00Z'), estadoSemaforo: 'VERDE' },
      { ...base, id: historica, fechaVencimiento: new Date('2026-11-20T12:00:00Z'), estadoSemaforo: 'VERDE', createdAt: new Date('2026-11-01T12:00:00Z') },
      { ...base, id: primeraCarga, trabajadorId: otroTrabajadorId, fechaVencimiento: new Date('2026-12-30T12:00:00Z'), estadoSemaforo: 'AMARILLO' },
    ] });
    avisos = new AvisosVencimientoService(config);
    recalc = new RecalculoEstadoService(restringido, avisos);
    await recalc.recalcularTrabajador(trabajadorId, new Date('2026-12-06T06:00:00Z'));
    await recalc.recalcularTrabajador(trabajadorId, new Date('2026-12-06T06:00:00Z'));
    const doc = await prisma.documento.findUniqueOrThrow({ where: { id: primeraCarga } });
    await restringido.withRlsContext({ rol: 'TRABAJADOR', trabajadorId: otroTrabajadorId }, async (tx: Prisma.TransactionClient) => {
      await avisos.registrar(tx, doc, tipo, doc.createdAt);
      await avisos.registrar(tx, doc, tipo, doc.createdAt);
    });
    correos = new CorreosNotificacionesService(restringido, config);
  }, 15_000);

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.envioNotificacion.deleteMany({ where: { usuarioId: { in: [usuarioId, rrhhId, otroRrhhId, ...cuentasCuota] } } });
      await prisma.documento.deleteMany({ where: { documentoTipoId: tipoId } });
      await prisma.usuario.deleteMany({ where: { empresaId: { in: [empresaId, otraEmpresaId] } } });
      await prisma.trabajadorEstadoContexto.deleteMany({ where: { mineraId } });
      await prisma.empresaMinera.deleteMany({ where: { mineraId } });
      await prisma.matrizRequisito.deleteMany({ where: { mineraId } });
      await prisma.minera.deleteMany({ where: { id: mineraId } });
      await prisma.cargo.deleteMany({ where: { id: cargoId } });
      await prisma.trabajador.deleteMany({ where: { empresaId: { in: [empresaId, otraEmpresaId] } } });
      await prisma.empresa.deleteMany({ where: { id: { in: [empresaId, otraEmpresaId] } } });
      await prisma.documentoTipo.deleteMany({ where: { id: tipoId } });
      await prisma.$executeRaw`DROP OWNED BY scrum23_pruebas_rls`;
      await prisma.$executeRaw`DROP ROLE scrum23_pruebas_rls`;
    } finally {
      await app?.close();
      await restringido?.$disconnect();
      await prisma.$disconnect();
    }
  });

  it('protege el disparador de recálculo con el secreto dedicado', async () => {
    expect((await fetch(rutaInterna, { method: 'POST' })).status).toBe(403);
    expect(encolar).not.toHaveBeenCalled();
    expect((await fetch(rutaInterna, { method: 'POST', headers: { 'X-Notificaciones-Secret': config.cronSecret } })).status).toBe(202);
    for (let intento = 0; intento < 3; intento++) {
      expect((await fetch(rutaInterna, { method: 'POST' })).status).toBe(403);
    }
    expect((await fetch(rutaInterna, { method: 'POST', headers: { 'X-Notificaciones-Secret': config.cronSecret } })).status).toBe(429);
    expect(encolar).toHaveBeenCalledTimes(1);
  });

  it('registra transiciones y primera carga sin duplicados ni avisos históricos', async () => {
    const avisos = await prisma.notificacionVencimiento.findMany({ where: { trabajadorId: { in: [trabajadorId, otroTrabajadorId] } } });
    expect(avisos).toHaveLength(3);
    expect(avisos).toEqual(expect.arrayContaining([
      expect.objectContaining({ documentoId: amarilla, estado: 'AMARILLO' }),
      expect.objectContaining({ documentoId: roja, estado: 'ROJO' }),
      expect.objectContaining({ documentoId: primeraCarga, estado: 'AMARILLO' }),
    ]));
    await expect(prisma.notificacionVencimiento.create({ data: {
      documentoId: roja, trabajadorId, estado: 'ROJO', documentoTipo: 'Licencia',
    } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('pagina, aísla lecturas y escrituras y conserva la primera marca', async () => {
    const lista = await solicitud(trabajadorId, '?page=1&limit=1');
    expect(lista.status).toBe(200);
    expect(await lista.json()).toMatchObject({ total: 2, notificaciones: [expect.objectContaining({ leidaEn: null })] });
    const propio = await prisma.notificacionVencimiento.findFirstOrThrow({ where: { trabajadorId } });
    const ajeno = await prisma.notificacionVencimiento.findFirstOrThrow({ where: { trabajadorId: otroTrabajadorId } });
    expect((await solicitud(trabajadorId, '/' + ajeno.id + '/leida', 'PATCH')).status).toBe(404);
    expect((await solicitud(trabajadorId, '?trabajadorId=' + otroTrabajadorId)).status).toBe(403);
    expect((await solicitud(trabajadorId, '', 'GET', 'RRHH')).status).toBe(403);
    expect((await solicitud(trabajadorId, '/' + propio.id + '/leida', 'PATCH')).status).toBe(204);
    const leida = await prisma.notificacionVencimiento.findUniqueOrThrow({ where: { id: propio.id } });
    expect(leida.leidaEn).not.toBeNull();
    expect((await solicitud(trabajadorId, '/' + propio.id + '/leida', 'PATCH')).status).toBe(204);
    await restringido.withRlsContext({ rol: 'TRABAJADOR', trabajadorId }, async (tx: Prisma.TransactionClient) => {
      expect(await tx.notificacionVencimiento.findUnique({ where: { id: ajeno.id } })).toBeNull();
      expect(await tx.notificacionVencimiento.updateMany({ where: { id: ajeno.id }, data: { leidaEn: hoy } })).toEqual({ count: 0 });
      expect(await tx.notificacionVencimiento.findUnique({ where: { id: propio.id } })).toMatchObject({ leidaEn: leida.leidaEn });
    });
  });

  it('agrupa avisos, limita el resumen por empresa y reintenta con la misma clave', async () => {
    await correos.preparar(hoy);
    await correos.preparar(hoy);
    const envios = await prisma.envioNotificacion.findMany({ where: { usuarioId: { in: [usuarioId, rrhhId, otroRrhhId] } } });
    expect(envios).toHaveLength(3);
    const lote = envios.find(envio => envio.usuarioId === usuarioId)!;
    const resumen = envios.find(envio => envio.usuarioId === rrhhId)!;
    expect(resumen.cuerpo).toContain('2026-11-20');
    expect(resumen.cuerpo).not.toContain('Otro Prueba');
    expect(resumen.cuerpo).not.toContain(trabajadorId);
    expect(envios.find(envio => envio.usuarioId === otroRrhhId)?.cuerpo).toContain('Otro Prueba');
    expect(await prisma.notificacionVencimiento.count({ where: { envioId: lote.id } })).toBe(2);
    await restringido.withRlsContext(CONTEXTO_NOTIFICACIONES, (tx: Prisma.TransactionClient) =>
      tx.envioNotificacion.updateMany({ where: { id: { in: envios.filter(envio => envio.id !== lote.id).map(envio => envio.id) } },
        data: { disponibleEn: new Date('2026-12-06T23:00:00Z') } }));
    const proveedor = jest.spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('Proveedor no disponible'))
      .mockResolvedValue(new Response(null, { status: 202 }));
    try {
      await correos.enviarSiguiente(hoy);
      expect(await prisma.envioNotificacion.findUnique({ where: { id: lote.id } })).toMatchObject({ estado: 'PENDIENTE', intentos: 1 });
      await correos.enviarSiguiente(new Date(hoy.getTime() + 60_000));
      await correos.enviarSiguiente(new Date(hoy.getTime() + 120_000));
      expect(proveedor).toHaveBeenCalledTimes(2);
      expect(proveedor.mock.calls[0][1]).toMatchObject({ headers: { 'Idempotency-Key': 'vencimientos/' + lote.id } });
      expect(proveedor.mock.calls[0][1]?.body).toBe(proveedor.mock.calls[1][1]?.body);
      expect(await prisma.envioNotificacion.findUnique({ where: { id: lote.id } })).toMatchObject({ estado: 'ENVIADO', intentos: 2 });

      const siguiente = new Date(hoy.getTime() + 180_000);
      await prisma.envioNotificacion.update({
        where: { id: resumen.id },
        data: { disponibleEn: siguiente, intentos: 4 },
      });
      proveedor.mockResolvedValueOnce(new Response(null, { status: 503 }));
      await correos.enviarSiguiente(siguiente);
      await correos.enviarSiguiente(new Date(siguiente.getTime() + 60_000));
      expect(proveedor).toHaveBeenCalledTimes(3);
      expect(await prisma.envioNotificacion.findUnique({ where: { id: resumen.id } })).toMatchObject({ estado: 'FALLIDO', intentos: 5 });
    } finally {
      proveedor.mockRestore();
    }
  });

  it('recupera al día siguiente los avisos que superan la cuota diaria aunque el consumidor no se haya ejecutado', async () => {
    const diaLleno = new Date('2026-12-07T13:00:00Z');
    const diaSiguiente = new Date('2026-12-08T13:00:00Z');
    const doc = await prisma.documento.create({ data: {
      trabajadorId, documentoTipoId: tipoId, archivoUrl: 'ficticio', estadoSemaforo: 'AMARILLO',
    } });
    const aviso = await prisma.notificacionVencimiento.create({ data: {
      trabajadorId, documentoId: doc.id, documentoTipo: 'Prueba cuota', estado: 'AMARILLO', creadaEn: new Date('2026-12-07T06:00Z'),
    } });
    await prisma.envioNotificacion.createMany({ data: cuentasCuota.map(cuenta => ({
      usuarioId: cuenta, rol: 'TRABAJADOR', fechaLocal: '2026-12-07', destinatario: 'cuota@example.test',
      remitente: config.remitente, asunto: 'Prueba', cuerpo: 'Prueba', estado: 'ENVIADO', intentos: 1,
      expiraEn: new Date('2026-12-08T05:00Z'),
    })) });
    await correos.preparar(diaLleno);
    const proveedor = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 202 }));
    try {
      await correos.enviarSiguiente(diaLleno);
      expect(proveedor).not.toHaveBeenCalled();
    } finally {
      proveedor.mockRestore();
    }
    const loteOriginal = await prisma.envioNotificacion.findUniqueOrThrow({
      where: { usuarioId_fechaLocal: { usuarioId, fechaLocal: '2026-12-07' } },
    });
    expect(loteOriginal).toMatchObject({ estado: 'PENDIENTE', intentos: 0 });
    await correos.preparar(diaSiguiente);
    await correos.preparar(diaSiguiente);
    const loteRecuperado = await prisma.envioNotificacion.findUniqueOrThrow({
      where: { usuarioId_fechaLocal: { usuarioId, fechaLocal: '2026-12-08' } },
    });
    expect(loteRecuperado.cuerpo).toContain('Prueba cuota');
    expect(await prisma.notificacionVencimiento.findUnique({ where: { id: aviso.id } })).toMatchObject({ envioId: loteRecuperado.id });
    expect(await prisma.envioNotificacion.findUnique({ where: { id: loteOriginal.id } })).toMatchObject({ estado: 'FALLIDO', intentos: 0 });
  });


  it.each(['TRABAJADOR', 'RRHH'] as const)('niega escritura directa de contextos a %s', async rol => {
    const actor = { rol, trabajadorId: rol === 'TRABAJADOR' ? trabajadorId : null, empresaId };
    await expect(restringido.withRlsContext(actor, (tx: Prisma.TransactionClient) =>
      tx.trabajadorEstadoContexto.create({ data: { trabajadorId: otroTrabajadorId, mineraId, cargoId } }),
    )).rejects.toThrow(/row.level security/i);

    const { count } = await restringido.withRlsContext(actor, (tx: Prisma.TransactionClient) =>
      tx.trabajadorEstadoContexto.updateMany({ where: { trabajadorId, mineraId, cargoId }, data: { calculadoEn: hoy } }));
    expect(count).toBe(0);
  });

  it('revierte el cambio de color y el aviso si el recálculo se interrumpe', async () => {
    const fecha = new Date('2026-12-20T12:00:00Z');
    const original = avisos.registrar.bind(avisos);
    const control = jest.spyOn(avisos, 'registrar').mockImplementationOnce(async (...args) => {
      await original(...args);
      throw new Error('Interrupción de prueba');
    });
    try {
      await expect(recalc.recalcularTrabajador(trabajadorId, fecha)).rejects.toThrow('Interrupción de prueba');
    } finally {
      control.mockRestore();
    }

    expect(await prisma.documento.findUnique({ where: { id: amarilla } })).toMatchObject({ estadoSemaforo: 'AMARILLO' });
    expect(await prisma.notificacionVencimiento.count({ where: { documentoId: amarilla, estado: 'ROJO' } })).toBe(0);
    expect(await prisma.trabajadorEstadoContexto.findFirst({ where: { trabajadorId, mineraId } })).toMatchObject({
      calculadoEn: new Date('2026-12-06T06:00:00Z'),
    });
  });

  it('actualiza en el diario color, aviso y contexto con el mismo rol de sistema', async () => {
    const fecha = new Date('2026-12-20T12:00:00Z');
    await expect(recalc.recalcularTodosLosTrabajadores(fecha)).resolves.toMatchObject({
      exito: true, contextosCalculados: 2,
    });
    expect(await prisma.documento.findUnique({ where: { id: amarilla } })).toMatchObject({ estadoSemaforo: 'ROJO' });
    expect(await prisma.notificacionVencimiento.count({ where: { documentoId: amarilla, estado: 'ROJO' } })).toBe(1);
    expect(await prisma.trabajadorEstadoContexto.findFirst({ where: { trabajadorId, mineraId } })).toMatchObject({
      calculadoEn: fecha, es100Porciento: false,
    });
  });

});
