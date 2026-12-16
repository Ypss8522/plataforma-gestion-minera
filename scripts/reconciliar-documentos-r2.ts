import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { huellaObjeto } from '../src/common/storage/huella-objeto';
import { StorageService } from '../src/common/storage/storage.service';

const UN_DIA_MS = 24 * 60 * 60 * 1000;

export async function reconciliarDocumentosR2(
  prisma: Pick<PrismaClient, '$queryRaw' | 'documento'>,
  storage: Pick<StorageService, 'listarDocumentos'>,
  reportar: (huella: string) => void,
  ahora = new Date(),
) {
  const [contexto] = await prisma.$queryRaw<{ rlsActiva: boolean }[]>`
    SELECT row_security_active('public.documento') AS "rlsActiva"
  `;
  if (contexto?.rlsActiva !== false) throw new Error('La reconciliación requiere visibilidad global de documento.');

  const corte = ahora.getTime() - UN_DIA_MS;
  let revisados = 0;
  let sinReferencia = 0;
  for await (const pagina of storage.listarDocumentos()) {
    const claves = pagina.flatMap(({ Key, LastModified }) =>
      Key && LastModified && LastModified.getTime() < corte ? [Key] : []);
    if (claves.length === 0) continue;

    const documentos = await prisma.documento.findMany({
      where: { archivoUrl: { in: claves } },
      select: { archivoUrl: true },
    });
    const referencias = new Set(documentos.map(({ archivoUrl }) => archivoUrl));
    revisados += claves.length;
    for (const clave of claves) {
      if (referencias.has(clave)) continue;
      reportar(huellaObjeto(clave));
      sinReferencia++;
    }
  }
  return { revisados, sinReferencia };
}

async function main() {
  const url = process.env.DIRECT_URL;
  if (!url) {
    console.error('Define DIRECT_URL con la conexión administradora de la base de datos del mismo entorno que R2.');
    process.exitCode = 1;
    return;
  }
  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    const storage = new StorageService(new ConfigService());
    const resultado = await reconciliarDocumentosR2(prisma, storage, (huella) => {
      console.log(JSON.stringify({ posibleHuerfano: huella }));
    });
    console.log(JSON.stringify(resultado));
  } catch {
    console.error('No se completó la reconciliación. Comprueba la conexión administradora de PostgreSQL y el acceso de listado a R2.');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main().catch(() => {
    console.error('No se pudo finalizar la reconciliación de documentos.');
    process.exitCode = 1;
  });
}
