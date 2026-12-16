import { AcreditacionService } from './acreditacion.service';
import { RecalculoEstadoService } from './services/recalculo-estado.service';
import { StorageService } from '../common/storage/storage.service';
import { AvisosVencimientoService } from '../notificaciones/avisos-vencimiento.service';
import { PrismaService } from '../prisma/prisma.service';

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
    const storage = { subirArchivoBase64: jest.fn().mockResolvedValue('archivo'), obtenerUrlFirmadaLectura: jest.fn() };
    const avisos = { registrar: jest.fn() };
    const prisma = { withRlsContext: jest.fn((_actor, fn) => fn(tx)) };
    const servicio = new AcreditacionService(
      prisma as unknown as PrismaService, storage as unknown as StorageService,
      { recalcularTrabajador: jest.fn() } as unknown as RecalculoEstadoService, avisos as unknown as AvisosVencimientoService,
    );
    return { servicio, tx, storage, avisos, prisma };
  }

  it('registra un documento de su titular ya vencido en rojo y crea el aviso en la transacción', async () => {
    const { servicio, tx, avisos } = preparar();
    await expect(servicio.crearDocumento(dto, actor)).resolves.toMatchObject({ estadoSemaforo: 'ROJO' });
    expect(avisos.registrar).toHaveBeenCalledWith(tx, expect.objectContaining({ estadoSemaforo: 'ROJO' }), tipo, expect.any(Date));
  });

  it('rechaza al trabajador que intenta cargar un documento ajeno antes de acceder a datos o storage', async () => {
    const { servicio, prisma, storage } = preparar();
    await expect(servicio.crearDocumento({ ...dto, trabajadorId: 'otro' }, actor)).rejects.toMatchObject({ status: 403 });
    expect(prisma.withRlsContext).not.toHaveBeenCalled();
    expect(storage.subirArchivoBase64).not.toHaveBeenCalled();
  });

  it.each([
    [{ archivoMimeType: 'application/zip' }, 'TIPO_ARCHIVO_NO_PERMITIDO', 400],
    [{ archivoBase64: 'a'.repeat(14 * 1024 * 1024) }, 'ARCHIVO_MUY_GRANDE', 413],
    [{ fechaVencimiento: undefined }, 'VENCIMIENTO_REQUERIDO', 400],
  ] as const)('devuelve el error de carga %#', async (datos, code, status) => {
    const { servicio, storage } = preparar();
    await expect(servicio.crearDocumento({ ...dto, ...datos }, actor)).rejects.toMatchObject({ status, response: { error: { code } } });
    expect(storage.subirArchivoBase64).not.toHaveBeenCalled();
  });
});
