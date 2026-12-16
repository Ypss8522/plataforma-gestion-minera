import { PrismaClient } from '@prisma/client';
import { reconciliarDocumentosR2 } from '../../../scripts/reconciliar-documentos-r2';
import { huellaObjeto } from './huella-objeto';

describe('Reconciliación de documentos en R2', () => {
  const ahora = new Date('2026-12-16T12:00:00Z');
  const anterior = new Date('2026-12-14T12:00:00Z');
  const reciente = new Date('2026-12-16T11:00:00Z');
  const vinculado = 'documentos/uno/tipo/vinculado.pdf';
  const suelto = 'documentos/dos/tipo/suelto.pdf';

  function preparar(rlsActiva: boolean) {
    const findMany = jest.fn().mockResolvedValueOnce([{ archivoUrl: vinculado }]).mockResolvedValueOnce([]);
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ rlsActiva }]),
      documento: { findMany },
    } as unknown as PrismaClient;
    const storage = {
      listarDocumentos: jest.fn(async function* () {
        yield [
          { Key: vinculado, LastModified: anterior },
          { Key: 'documentos/reciente', LastModified: reciente },
          { Key: 'documentos/sin-fecha' },
        ];
        yield [{ Key: suelto, LastModified: anterior }];
      }),
    };
    const reportar = jest.fn();
    return { prisma, storage, reportar, findMany };
  }

  it('compara páginas con PostgreSQL y solo reporta huellas de objetos antiguos sin referencia', async () => {
    const { prisma, storage, reportar, findMany } = preparar(false);

    await expect(reconciliarDocumentosR2(prisma, storage, reportar, ahora))
      .resolves.toEqual({ revisados: 2, sinReferencia: 1 });
    expect(findMany.mock.calls.map(([args]) => args.where.archivoUrl.in)).toEqual([[vinculado], [suelto]]);
    expect(reportar.mock.calls).toEqual([[huellaObjeto(suelto)]]);
  });

  it('se detiene antes de consultar R2 si la conexión aplica RLS', async () => {
    const { prisma, storage, reportar, findMany } = preparar(true);

    await expect(reconciliarDocumentosR2(prisma, storage, reportar, ahora)).rejects.toThrow('visibilidad global');
    expect(storage.listarDocumentos).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
    expect(reportar).not.toHaveBeenCalled();
  });
});
