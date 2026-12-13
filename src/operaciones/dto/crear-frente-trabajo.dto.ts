import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { EstadoFrenteTrabajo } from '@prisma/client';

export class CrearFrenteTrabajoDto {
  @IsOptional()
  @IsUUID()
  empresaId?: string;

  @IsUUID('4', { message: 'mineraId debe ser un UUID v4 válido' })
  @IsNotEmpty({ message: 'mineraId es obligatorio' })
  mineraId: string;

  @IsString({ message: 'nombre debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'nombre es obligatorio' })
  nombre: string;

  @IsDateString({}, { message: 'fechaInicio debe ser una fecha válida en formato ISO 8601' })
  @IsNotEmpty({ message: 'fechaInicio es obligatoria' })
  fechaInicio: string;

  @IsOptional()
  @IsDateString({}, { message: 'fechaFin debe ser una fecha válida en formato ISO 8601' })
  fechaFin?: string;

  @IsOptional()
  @IsEnum(EstadoFrenteTrabajo, { message: 'estado debe ser PLANIFICADO, ACTIVO o CERRADO' })
  estado?: EstadoFrenteTrabajo = EstadoFrenteTrabajo.PLANIFICADO;
}
