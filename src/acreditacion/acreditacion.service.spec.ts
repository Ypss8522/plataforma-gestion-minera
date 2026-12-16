import { AcreditacionService } from './acreditacion.service';
import { RecalculoEstadoService } from './services/recalculo-estado.service';
import { StorageService } from '../common/storage/storage.service';
import { AvisosVencimientoService } from '../notificaciones/avisos-vencimiento.service';
import { PrismaService } from '../prisma/prisma.service';
import { Logger } from '@nestjs/common';
import { huellaObjeto } from '../common/storage/huella-objeto';

describe('Carga de documentos con avisos de vencimiento', () => {
  const actor = { usuarioId: 'usuario', email: 'prueba@example.test', rol: 'TRABAJADOR', empresaId: 'empresa', trabajadorId: 'titular' };
  const dto = { trabajadorId: 'titular', documentoTipoId: 'tipo', archivoBase64: 'cHJ1ZWJh', fechaVencimiento: '2020-01-01' };
  const tipo = { id: 'tipo', nombre: 'Licencia', requiereVencimiento: true, ventanaAlertaDias: 30 };

  function preparar() {
    const tx = {
      trabajador: { findUnique: jest.fn().mockResolvedValue({ empresaId: actor.empresaId }) },
      documentoTipo: { findUnique: jest.fn().mockResolvedValue(tipo) },
      documento: { create: jest.fn(({ data }) => Promise.resolve({ ...data, id: 'documento', createdAt: new Date() })) },
    };
    const storage = {
      subirArchivoBase64: jest.fn().mockResolvedValue('archivo'),
      eliminarArchivo: jest.fn(),
      obtenerUrlFirmadaLectura: jest.fn(),
    };
    const avisos = { registrar: jest.fn() };
    const recalc = { recalcularTrabajador: jest.fn() };
    const prisma = { withRlsContext: jest.fn((_actor, fn) => fn(tx)) };
    const servicio = new AcreditacionService(
      prisma as unknown as PrismaService, storage as unknown as StorageService,
      recalc as unknown as RecalculoEstadoService, avisos as unknown as AvisosVencimientoService,
    );
    return { servicio, tx, storage, avisos, prisma, recalc };
  }

  afterEach(() => jest.restoreAllMocks());

  it('registra un documento de su titular ya vencido en rojo y crea el aviso en la transacción', async () => {
    const { servicio, tx, avisos, storage } = preparar();
    await expect(servicio.crearDocumento(dto, actor)).resolves.toMatchObject({ estadoSemaforo: 'ROJO' });
    expect(avisos.registrar).toHaveBeenCalledWith(tx, expect.objectContaining({ estadoSemaforo: 'ROJO' }), tipo, expect.any(Date));
    expect(storage.eliminarArchivo).not.toHaveBeenCalled();
  });

  it('elimina el objeto y conserva el error si falla el INSERT', async () => {
    const { servicio, tx, storage, recalc } = preparar();
    const error = new Error('INSERT rechazado');
    tx.documento.create.mockRejectedValueOnce(error);

    await expect(servicio.crearDocumento(dto, actor)).rejects.toBe(error);
    expect(storage.eliminarArchivo).toHaveBeenCalledTimes(1);
    expect(storage.eliminarArchivo).toHaveBeenCalledWith('archivo');
    expect(recalc.recalcularTrabajador).not.toHaveBeenCalled();
    expect(storage.obtenerUrlFirmadaLectura).not.toHaveBeenCalled();
  });

  it('registra una huella si falla el borrado después de revertir el documento y su aviso', async () => {
    const { servicio, avisos, storage } = preparar();
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const archivo = 'documentos/trabajador-ficticio/tipo/documento.pdf';
    const error = new Error('Fallo al guardar el aviso');
    avisos.registrar.mockRejectedValueOnce(error);
    storage.subirArchivoBase64.mockResolvedValueOnce(archivo);
    storage.eliminarArchivo.mockRejectedValueOnce(new Error('Fallo de R2 para ' + archivo));

    await expect(servicio.crearDocumento(dto, actor)).rejects.toBe(error);
    expect(storage.eliminarArchivo).toHaveBeenCalledWith(archivo);
    expect(log.mock.calls).toEqual([[`Falló la limpieza de la subida. Conciliar objeto ${huellaObjeto(archivo)}.`]]);
  });

  it('conserva el objeto si se pierde la confirmación después de preparar la escritura', async () => {
    const { servicio, tx, storage, prisma } = preparar();
    const log = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const error = new Error('Confirmación perdida');
    prisma.withRlsContext.mockImplementationOnce((_actor, fn) => fn(tx))
      .mockImplementationOnce(async (_actor, fn) => {
        await fn(tx);
        throw error;
      });

    await expect(servicio.crearDocumento(dto, actor)).rejects.toBe(error);
    expect(storage.eliminarArchivo).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(`Confirmación de escritura incierta. Conciliar objeto ${huellaObjeto('archivo')}.`);
  });

  it('conserva el documento y su objeto si falla el recálculo posterior', async () => {
    const { servicio, storage, recalc } = preparar();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    recalc.recalcularTrabajador.mockRejectedValueOnce(new Error('Recálculo no disponible'));

    await expect(servicio.crearDocumento(dto, actor)).resolves.toMatchObject({ id: 'documento' });
    expect(storage.eliminarArchivo).not.toHaveBeenCalled();
    expect(storage.obtenerUrlFirmadaLectura).toHaveBeenCalledWith('archivo');
  });

  it('rechaza al trabajador que intenta cargar un documento ajeno antes de acceder a datos o storage', async () => {
    const { servicio, prisma, storage } = preparar();
    await expect(servicio.crearDocumento({ ...dto, trabajadorId: 'otro' }, actor)).rejects.toMatchObject({ status: 403 });
    expect(prisma.withRlsContext).not.toHaveBeenCalled();
    expect(storage.subirArchivoBase64).not.toHaveBeenCalled();
  });

  it.each([
    [{ archivoBase64: 'a'.repeat(14 * 1024 * 1024) }, 'ARCHIVO_MUY_GRANDE', 413],
    [{ fechaVencimiento: undefined }, 'VENCIMIENTO_REQUERIDO', 400],
  ] as const)('devuelve el error de carga %#', async (datos, code, status) => {
    const { servicio, storage } = preparar();
    await expect(servicio.crearDocumento({ ...dto, ...datos }, actor)).rejects.toMatchObject({ status, response: { error: { code } } });
    expect(storage.subirArchivoBase64).not.toHaveBeenCalled();
  });
});
