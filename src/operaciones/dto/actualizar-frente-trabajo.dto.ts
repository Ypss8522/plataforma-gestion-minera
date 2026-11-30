import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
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
  fechaFin?: string;

  @IsOptional()
  @IsEnum(EstadoFrenteTrabajo, { message: 'estado debe ser PLANIFICADO, ACTIVO o CERRADO' })
  estado?: EstadoFrenteTrabajo;
}
