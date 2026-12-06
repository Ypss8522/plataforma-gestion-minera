import { PartialType } from '@nestjs/mapped-types';
import { CategoriaDocumento } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const COLOR_HEX_REGEX = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

const parseBoolean = ({ value }: { value: unknown }) => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
};

// ----------------------------------------------------
// MINERA Y TEMA
// ----------------------------------------------------

export class ConfigurarTemaMineraDto {
  @IsString({ message: 'colorHex debe ser una cadena de texto' })
  @Matches(COLOR_HEX_REGEX, { message: 'colorHex debe ser un color hexadecimal válido (ej. #0033A0)' })
  colorHex!: string;

  @IsOptional()
  @IsString({ message: 'tipografia debe ser una cadena de texto' })
  @MaxLength(80)
  tipografia?: string;

  @IsOptional()
  @IsIn(['claro', 'oscuro'], { message: 'modo debe ser claro u oscuro' })
  modo?: 'claro' | 'oscuro' = 'claro';
}

export class CrearMineraDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'nombre debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'nombre es obligatorio' })
  @MaxLength(120)
  nombre!: string;

  @IsOptional()
  @Matches(COLOR_HEX_REGEX, { message: 'colorPrimario debe ser un color hexadecimal válido (ej. #0033A0)' })
  colorPrimario?: string;

  @IsOptional()
  @Matches(COLOR_HEX_REGEX, { message: 'colorSecundario debe ser un color hexadecimal válido (ej. #FFC72C)' })
  colorSecundario?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ConfigurarTemaMineraDto)
  tema?: ConfigurarTemaMineraDto;
}

export class ActualizarMineraDto extends PartialType(CrearMineraDto) {}

// ----------------------------------------------------
// CARGO
// ----------------------------------------------------

export class CrearCargoDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'nombre debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'nombre es obligatorio' })
  @MaxLength(120)
  nombre!: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  descripcion?: string;
}

export class ActualizarCargoDto extends PartialType(CrearCargoDto) {}

// ----------------------------------------------------
// DOCUMENTO TIPO
// ----------------------------------------------------

export class CrearDocumentoTipoDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'nombre debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'nombre es obligatorio' })
  @MaxLength(150)
  nombre!: string;

  @IsEnum(CategoriaDocumento, {
    message: 'categoria debe ser IDENTIDAD, ANTECEDENTE, MEDICO, LICENCIA o CURSO',
  })
  categoria!: CategoriaDocumento;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'ventanaAlertaDias debe ser un número entero' })
  @Min(0)
  @Max(365)
  ventanaAlertaDias?: number = 30;

  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean({ message: 'requiereVencimiento debe ser booleano' })
  requiereVencimiento?: boolean = true;
}

export class ActualizarDocumentoTipoDto extends PartialType(CrearDocumentoTipoDto) {}

// ----------------------------------------------------
// MATRIZ DE REQUISITOS CON VERSIONADO
// ----------------------------------------------------

export class ItemRequisitoMatrizDto {
  @IsUUID('4', { message: 'documentoTipoId debe ser un UUID v4 válido' })
  documentoTipoId!: string;

  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean({ message: 'obligatorio debe ser booleano' })
  obligatorio?: boolean = true;
}

export class PublicarVersionMatrizDto {
  @IsUUID('4', { message: 'mineraId debe ser un UUID v4 válido' })
  mineraId!: string;

  @IsUUID('4', { message: 'cargoId debe ser un UUID v4 válido' })
  cargoId!: string;

  @IsArray({ message: 'requisitos debe ser un arreglo' })
  @ValidateNested({ each: true })
  @Type(() => ItemRequisitoMatrizDto)
  requisitos!: ItemRequisitoMatrizDto[];
}

export class ActualizarRequisitoMatrizDto {
  @Transform(parseBoolean)
  @IsBoolean({ message: 'obligatorio debe ser booleano' })
  obligatorio!: boolean;
}

export class ListarMatrizRequisitosQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'mineraId debe ser un UUID v4 válido' })
  mineraId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'cargoId debe ser un UUID v4 válido' })
  cargoId?: string;

  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean({ message: 'soloVigentes debe ser booleano' })
  soloVigentes?: boolean = true;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}

export class HistorialMatrizQueryDto {
  @IsUUID('4', { message: 'mineraId debe ser un UUID v4 válido' })
  mineraId!: string;

  @IsUUID('4', { message: 'cargoId debe ser un UUID v4 válido' })
  cargoId!: string;
}
