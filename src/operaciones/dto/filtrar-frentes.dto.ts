import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { EstadoFrenteTrabajo } from '@prisma/client';

export class FiltrarFrentesDto {
  @IsOptional()
  @IsUUID('4', { message: 'mineraId debe ser un UUID v4 válido' })
  mineraId?: string;

  @IsOptional()
  @IsEnum(EstadoFrenteTrabajo, { message: 'estado debe ser PLANIFICADO, ACTIVO o CERRADO' })
  estado?: EstadoFrenteTrabajo;

  @IsOptional()
  @IsDateString()
  desde?: string;

  @IsOptional()
  @IsDateString()
  hasta?: string;
}
