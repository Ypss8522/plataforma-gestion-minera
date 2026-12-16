import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { InternalServerErrorException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Prisma, RolUsuario } from '@prisma/client';
import { JwtStrategy } from '../auth/jwt.strategy';
import { configurarParsersHttp } from '../common/configurar-parsers-http';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { StorageService } from '../common/storage/storage.service';
import { AvisosVencimientoService } from '../notificaciones/avisos-vencimiento.service';
import { NotificacionesConfig } from '../notificaciones/notificaciones.config';
import { PrismaService } from '../prisma/prisma.service';
import { AcreditacionController } from './acreditacion.controller';
import { AcreditacionService } from './acreditacion.service';
import { LIMITE_ARCHIVO_BYTES, LIMITE_CUERPO_DOCUMENTO_BYTES, RUTA_DOCUMENTOS } from './constants/documentos.constants';
import { RecalculoScheduler } from './schedulers/recalculo.scheduler';
import { RecalculoEstadoService } from './services/recalculo-estado.service';
import { TrabajadoresService } from './trabajadores/trabajadores.service';
import { MobileService } from '../mobile/mobile.service';

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const appUrl = process.env.TEST_DATABASE_APP_URL;
const suite = adminUrl && appUrl ? describe : describe.skip;

// Una página PDF en blanco y dos imágenes de un píxel.
const pdfBase64 = [
  'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5',
  'cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudC',
  'AyIDAgUiAvTWVkaWFCb3ggWzAgMCA3MiA3Ml0gL1Jlc291cmNlcyA8PCA+PiAvQ29udGVudHMgNCAwIFIgPj4KZW5kb2JqCjQgMC',
  'BvYmoKPDwgL0xlbmd0aCAwID4+CnN0cmVhbQplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA1CjAwMDAwMDAwMDAgNjU1MzUgZiAK',
  'MDAwMDAwMDAwOSAwMDAwMCBuIAowMDAwMDAwMDU4IDAwMDAwIG4gCjAwMDAwMDAxMTUgMDAwMDAgbiAKMDAwMDAwMDIxNyAwMDAw',
  'MCBuIAp0cmFpbGVyCjw8IC9TaXplIDUgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjI2NQolJUVPRgo=',
].join('');
const jpegBase64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/'
  + 'wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVL//2Q==';
const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQAAAAA3bvkkAAAACklEQVQI12NoAAAAggCB3UNq9AAAAABJRU5ErkJggg==';

suite('Autorización, límites y RLS de carga de documentos', () => {
  const [empresaId, otraEmpresaId, titularId, ajenoId, inexistenteId, tipoId, documentoAjenoId] =
    Array.from({ length: 7 }, () => randomUUID());
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  let enviar: jest.SpyInstance;
  const recalc = { recalcularTrabajador: jest.fn().mockResolvedValue(null) };
  let admin: PrismaService;
  let runtime: PrismaService;
  let app: NestExpressApplication;
  let ruta: string;

  const actor = (rol: RolUsuario, empresa: string | null, trabajadorId: string | null = null): JwtPayload => ({
    usuarioId: randomUUID(), email: 'prueba@example.test', rol, empresaId: empresa, trabajadorId,
  });

  function solicitar(usuario: JwtPayload, trabajadorId: string, archivoBase64 = pdfBase64, archivoMimeType?: string,
    reemplazaDocumentoId?: string,
  ) {
    return fetch(ruta, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + jwt.sign(usuario),
        'content-type': 'application/json',
        connection: 'close',
      },
      body: JSON.stringify({
        trabajadorId, documentoTipoId: tipoId, archivoBase64, archivoMimeType, reemplazaDocumentoId, fechaVencimiento: '2020-01-01',
      }),
    });
  }

  beforeAll(async () => {
    // Esta suite usa actores ficticios y verifica los permisos posteriores a la validación de sesión.
    jest.spyOn(JwtStrategy.prototype, 'validate').mockImplementation(async (actor) => actor as JwtPayload);
    enviar = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({ $metadata: {} } as never);
    const storage = new StorageService(new ConfigService({
      STORAGE_BUCKET: 'pruebas',
      STORAGE_ENDPOINT: 'https://storage.example.test',
      STORAGE_ACCESS_KEY_ID: 'acceso-ficticio',
      STORAGE_SECRET_ACCESS_KEY: 'llave-ficticia',
    }));
    admin = new PrismaService({ datasourceUrl: adminUrl });
    runtime = new PrismaService({ datasourceUrl: appUrl });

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
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configurarParsersHttp(app);
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    ruta = (await app.getUrl()) + RUTA_DOCUMENTOS;
  }, 15_000);

  beforeEach(() => {
    enviar.mockClear();
    recalc.recalcularTrabajador.mockClear();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    try {
      await app?.close();
      if (!admin) return;
      await admin.documento.deleteMany({ where: { documentoTipoId: tipoId } });
      await admin.documentoTipo.deleteMany({ where: { id: tipoId } });
      await admin.trabajador.deleteMany({ where: { id: { in: [titularId, ajenoId] } } });
      await admin.empresa.deleteMany({ where: { id: { in: [empresaId, otraEmpresaId] } } });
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
    expect(enviar).toHaveBeenCalledTimes(1);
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
    ['RRHH', empresaId, null, ajenoId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
    ['RRHH', null, null, titularId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['OPERACIONES', empresaId, null, ajenoId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
    ['OPERACIONES', null, null, titularId, 403, 'CARGA_DOCUMENTO_NO_AUTORIZADA'],
    ['GERENCIA', empresaId, null, titularId, 403, 'ROL_NO_AUTORIZADO'],
    ['SUPER_ADMIN', null, null, inexistenteId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
    ['RRHH', empresaId, null, inexistenteId, 404, 'TRABAJADOR_NO_ENCONTRADO'],
  ] as const)('rechaza la carga de %s fuera de ámbito o sin expediente [caso %#]', async (rol, empresa, id, expediente, status, code) => {
    const respuesta = await solicitar(actor(rol, empresa, id), expediente);
    expect(respuesta.status).toBe(status);
    expect(await respuesta.json()).toMatchObject({ error: { code } });
    expect(enviar).not.toHaveBeenCalled();
    expect(recalc.recalcularTrabajador).not.toHaveBeenCalled();
  });

  it.each([
    ['sin token', undefined, LIMITE_CUERPO_DOCUMENTO_BYTES, 401],
    ['token inválido', 'inválido', LIMITE_CUERPO_DOCUMENTO_BYTES, 401],
    ['rol sin acceso', RolUsuario.GERENCIA, LIMITE_CUERPO_DOCUMENTO_BYTES + 1, 403],
    ['rol autorizado', RolUsuario.RRHH, LIMITE_CUERPO_DOCUMENTO_BYTES + 1, 413],
  ] as const)('responde sin esperar el cuerpo para %s', async (_caso, credencial, longitud, status) => {
    const token = credencial === 'inválido' || !credencial ? credencial : jwt.sign(actor(credencial, empresaId));
    const respuesta = await new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const url = new URL(ruta);
      url.pathname = url.pathname.toUpperCase() + '/';
      const req = request(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': longitud,
          connection: 'close',
          ...(token && { authorization: 'Bearer ' + token }),
        },
      }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('error', reject);
        res.on('end', () => {
          resolve({ status: res.statusCode, body });
          req.destroy();
        });
      });
      req.setTimeout(2000, () => req.destroy(new Error('El servidor esperó el cuerpo antes de responder.')));
      req.on('error', reject);
      // Anuncia el cuerpo pero deja la conexión sin enviar los bytes restantes.
      req.write('{');
    });
    expect(respuesta.status).toBe(status);
    if (status === 413) expect(JSON.parse(respuesta.body)).toMatchObject({ error: { code: 'CUERPO_DOCUMENTO_MUY_GRANDE' } });
    expect(enviar).not.toHaveBeenCalled();
  });

  it.each([
    [LIMITE_ARCHIVO_BYTES - 1, 201],
    [LIMITE_ARCHIVO_BYTES, 201],
    [LIMITE_ARCHIVO_BYTES + 1, 413],
  ])('aplica el límite al archivo de %i bytes', async (tamaño, status) => {
    const archivo = Buffer.alloc(tamaño);
    archivo.write('%PDF-1.4\n');
    const respuesta = await solicitar(actor(RolUsuario.RRHH, empresaId), titularId, archivo.toString('base64'));
    expect(respuesta.status).toBe(status);
    expect(enviar).toHaveBeenCalledTimes(status === 201 ? 1 : 0);
    const body = await respuesta.json();
    if (status === 413) expect(body).toMatchObject({ error: { code: 'ARCHIVO_MUY_GRANDE' } });
  });

  it('devuelve 413 para un JSON demasiado grande enviado sin longitud declarada', async () => {
    const respuesta = await new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const req = request(ruta, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + jwt.sign(actor(RolUsuario.RRHH, empresaId)),
          'content-type': 'application/json',
          'transfer-encoding': 'chunked',
          connection: 'close',
        },
      }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, body }));
      });
      req.on('error', reject);
      req.end(Buffer.alloc(LIMITE_CUERPO_DOCUMENTO_BYTES + 1, 32));
    });
    expect(respuesta.status).toBe(413);
    expect(JSON.parse(respuesta.body)).toMatchObject({ error: { code: 'CUERPO_DOCUMENTO_MUY_GRANDE' } });
    expect(enviar).not.toHaveBeenCalled();
  });

  it.each([
    ['PDF', pdfBase64, 'image/jpeg', 'application/pdf', 'pdf'],
    ['JPEG', jpegBase64, 'application/pdf', 'image/jpeg', 'jpg'],
    ['PNG', pngBase64, undefined, 'image/png', 'png'],
  ])('usa el tipo real y guarda %s como adjunto', async (_caso, archivo, declarado, mime, extension) => {
    const respuesta = await solicitar(actor(RolUsuario.RRHH, empresaId), titularId, archivo, declarado);
    expect(respuesta.status).toBe(201);
    const { id } = await respuesta.json();
    expect(enviar).toHaveBeenCalledTimes(1);
    const [comando] = enviar.mock.calls[0] as [PutObjectCommand];
    expect(comando).toBeInstanceOf(PutObjectCommand);
    expect(comando.input).toMatchObject({
      ContentType: mime,
      ContentDisposition: 'attachment',
      Body: Buffer.from(archivo, 'base64'),
      Key: expect.stringMatching(new RegExp(`\\.${extension}$`)),
    });
    await expect(admin.documento.findUnique({ where: { id } }))
      .resolves.toMatchObject({ archivoUrl: comando.input.Key });
  });

  it.each([
    ['HTML declarado como PDF', Buffer.from('<p>Texto de prueba</p>'), 'application/pdf'],
    ['texto declarado como PDF', Buffer.from('Archivo de texto'), 'application/pdf'],
    ['bytes sin formato declarados como imagen', Buffer.from([11, 22, 33, 44, 55, 66]), 'image/jpeg'],
    ['GIF declarado como PNG', Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), 'image/png'],
    ['PNG incompleto', Buffer.from(pngBase64, 'base64').subarray(0, 12), 'image/png'],
    ['archivo vacío', Buffer.alloc(0), 'application/pdf'],
  ])('rechaza con 400 %s antes de almacenar o crear el documento', async (_caso, archivo, declarado) => {
    const antes = await admin.documento.count({ where: { trabajadorId: titularId } });
    const respuesta = await solicitar(actor(RolUsuario.RRHH, empresaId), titularId, archivo.toString('base64'), declarado);
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ error: { code: 'TIPO_ARCHIVO_NO_PERMITIDO' } });
    expect(enviar).not.toHaveBeenCalled();
    expect(recalc.recalcularTrabajador).not.toHaveBeenCalled();
    expect(await admin.documento.count({ where: { trabajadorId: titularId } })).toBe(antes);
  });

  it('revierte el INSERT y borra el mismo objeto si falla el aviso de la carga', async () => {
    const antes = await admin.documento.count({ where: { trabajadorId: titularId } });
    const registrar = jest.spyOn(AvisosVencimientoService.prototype, 'registrar')
      .mockRejectedValueOnce(new InternalServerErrorException('Fallo simulado del aviso.'));
    try {
      const respuesta = await solicitar(actor(RolUsuario.RRHH, empresaId), titularId);
      expect(respuesta.status).toBe(500);
      const [subida, borrado] = enviar.mock.calls.map(([comando]) => comando);
      expect(enviar).toHaveBeenCalledTimes(2);
      expect(subida).toBeInstanceOf(PutObjectCommand);
      expect(borrado).toBeInstanceOf(DeleteObjectCommand);
      expect(borrado.input).toEqual({ Bucket: subida.input.Bucket, Key: subida.input.Key });
      expect(await admin.documento.count({ where: { trabajadorId: titularId } })).toBe(antes);
      expect(recalc.recalcularTrabajador).not.toHaveBeenCalled();
    } finally {
      registrar.mockRestore();
    }
  });

  it('vincula una sola renovación y excluye de la evidencia el documento reemplazado', async () => {
    const rrhh = actor(RolUsuario.RRHH, empresaId);
    const anterior = await admin.documento.create({
      data: { trabajadorId: titularId, documentoTipoId: tipoId, archivoUrl: 'prueba/renovar', estadoSemaforo: 'VERDE' },
    });
    const trabajadores = new TrabajadoresService(runtime);
    const buscar = () => trabajadores.buscar({ apellido: 'Prueba', pagina: 1, limite: 25, incluirInactivos: false }, rrhh);
    expect((await buscar()).trabajadores[0]).toMatchObject({ peorEstado: 'VERDE' });
    expect((await trabajadores.listarDocumentosRenovables(titularId, tipoId, rrhh)).some(doc => doc.id === anterior.id)).toBe(true);

    const ajeno = await solicitar(rrhh, titularId, pdfBase64, undefined, documentoAjenoId);
    expect(ajeno.status).toBe(409);
    expect(enviar).not.toHaveBeenCalled();
    const respuestas = await Promise.all([
      solicitar(rrhh, titularId, pdfBase64, undefined, anterior.id),
      solicitar(rrhh, titularId, pdfBase64, undefined, anterior.id),
    ]);
    expect(respuestas.map(respuesta => respuesta.status).sort()).toEqual([201, 409]);
    await Promise.all(respuestas.map(respuesta => respuesta.json()));
    expect(await admin.documento.count({ where: { reemplazaDocumentoId: anterior.id } })).toBe(1);
    expect((await buscar()).trabajadores[0]).toMatchObject({ peorEstado: 'ROJO', documentosRojos: 1 });
    expect((await new MobileService(runtime).obtenerMiEstado(titularId)).documentos)
      .toEqual([expect.objectContaining({ estadoSemaforo: 'ROJO' })]);
    expect((await trabajadores.listarDocumentosRenovables(titularId, tipoId, rrhh)).some(doc => doc.id === anterior.id)).toBe(false);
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
