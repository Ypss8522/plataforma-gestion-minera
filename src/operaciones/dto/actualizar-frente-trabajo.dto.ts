import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { EstadoFrenteTrabajo } from '@prisma/client';

export class ActualizarFrenteTrabajoDto {
  @IsOptional()
  @IsString({ message: 'nombre debe ser una cadena de texto' })
  nombre?: string;

  @IsOptional()
  @IsDateString({}, { message: 'fechaInicio debe ser una fecha válida en formato ISO 8601' })
  fechaInicio?: string;

  @IsOptional()
  @IsDateString({}, { message: 'fechaFin debe ser una fecha válida en formato ISO 8601' })
  fechaFin?: string | null;

  @IsOptional()
  @IsEnum(EstadoFrenteTrabajo, { message: 'estado debe ser PLANIFICADO, ACTIVO o CERRADO' })
  estado?: EstadoFrenteTrabajo;

  @IsOptional()
  @IsBoolean()
  forzarOverride?: boolean;

  @ValidateIf((dto) => dto.forzarOverride === true)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  overrideMotivo?: string;
}
