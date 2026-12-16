import { IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';

export class CrearDocumentoDto {
  @IsUUID()
  trabajadorId: string;

  @IsUUID()
  documentoTipoId: string;

  @IsOptional()
  @IsUUID()
  reemplazaDocumentoId?: string;

  @IsOptional()
  @IsDateString()
  fechaEmision?: string;

  @IsOptional()
  @IsDateString()
  fechaVencimiento?: string;

  @IsString()
  archivoBase64: string;

  // Campo de compatibilidad. El almacenamiento detecta el tipo desde el archivo.
  @IsOptional()
  @IsString()
  archivoMimeType?: string;
}
