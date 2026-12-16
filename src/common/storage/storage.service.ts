import { BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, paginateListObjectsV2, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v4 as uuidv4 } from 'uuid';
import { fromBuffer } from 'file-type';

const MIME_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const PREFIJO_DOCUMENTOS = 'documentos/';

@Injectable()
export class StorageService {
  private readonly s3Client: S3Client;
  private readonly bucket: string;
  private readonly urlExpirySeconds: number;
  private readonly logger = new Logger(StorageService.name);

  constructor(private readonly configService: ConfigService) {
    this.bucket = this.requireEnv('STORAGE_BUCKET');
    this.urlExpirySeconds = parseInt(
      this.configService.get<string>('STORAGE_SIGNED_URL_EXPIRY_SECONDS', '300'),
      10,
    );

    this.s3Client = new S3Client({
      region: 'auto',
      endpoint: this.requireEnv('STORAGE_ENDPOINT'),
      credentials: {
        accessKeyId: this.requireEnv('STORAGE_ACCESS_KEY_ID'),
        secretAccessKey: this.requireEnv('STORAGE_SECRET_ACCESS_KEY'),
      },
    });
  }

  private requireEnv(key: string): string {
    const value = this.configService.get<string>(key);
    if (!value) {
      throw new Error(`[StorageService] Falta la variable de entorno "${key}".`);
    }
    return value;
  }

  /** Segundos de validez de las URLs firmadas (se informa en las respuestas de la API). */
  get expiracionUrlSegundos(): number {
    return this.urlExpirySeconds;
  }

  /**
   * IMPORTANTE: trabajadorId y documentoTipoId deben venir siempre de un
   * contexto autorizado (JWT / query filtrada), nunca de un input arbitrario.
   */
  async subirArchivoBase64(
    base64Data: string,
    trabajadorId: string,
    documentoTipoId: string,
  ): Promise<string> {
    const buffer = Buffer.from(base64Data, 'base64');

    // El detector puede lanzar al leer un archivo incompleto.
    const tipo = await fromBuffer(buffer).catch(() => undefined);

    if (!tipo || !MIME_PERMITIDOS.has(tipo.mime)) {
      throw new BadRequestException({
        error: { code: 'TIPO_ARCHIVO_NO_PERMITIDO', message: 'Adjunta un archivo PDF, JPEG o PNG que se pueda identificar.' },
      });
    }

    try {
      const fileKey = `${PREFIJO_DOCUMENTOS}${trabajadorId}/${documentoTipoId}/${uuidv4()}.${tipo.ext}`;

      await this.s3Client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: fileKey,
        Body: buffer,
        ContentType: tipo.mime,
        ContentDisposition: 'attachment',
      }));

      return fileKey;
    } catch (error) {
      this.logger.error(`Error al subir archivo a R2: ${(error as Error).message}`);
      throw new InternalServerErrorException({
        error: { code: 'STORAGE_UPLOAD_ERROR', message: 'No se pudo guardar el archivo.' },
      });
    }
  }

  async eliminarArchivo(fileKey: string): Promise<void> {
    await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: fileKey }), {
      abortSignal: AbortSignal.timeout(5000),
    });
  }

  async *listarDocumentos() {
    const paginas = paginateListObjectsV2({ client: this.s3Client }, { Bucket: this.bucket, Prefix: PREFIJO_DOCUMENTOS });
    for await (const pagina of paginas) {
      yield pagina.Contents ?? [];
    }
  }

  /**
   * IMPORTANTE: el fileKey debe venir siempre de una consulta a `documento`
   * ya filtrada por el trabajador autorizado — nunca aceptado del cliente.
   */
  async obtenerUrlFirmadaLectura(fileKey: string): Promise<string> {
    try {
      const command = new GetObjectCommand({ Bucket: this.bucket, Key: fileKey });
      return await getSignedUrl(this.s3Client, command, { expiresIn: this.urlExpirySeconds });
    } catch (error) {
      this.logger.error(`Error al generar URL firmada: ${(error as Error).message}`);
      throw new InternalServerErrorException({
        error: { code: 'STORAGE_SIGN_ERROR', message: 'No se pudo acceder al documento.' },
      });
    }
  }
}
