import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { EstadoFrenteTrabajo } from '@prisma/client';

const parseBoolean = ({ value }: { value: unknown }) => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
};

export class ReporteDeficitQueryDto {
  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean({ message: 'soloAl100 debe ser un valor booleano (true o false)' })
  soloAl100?: boolean = true;
}

export class ReporteDeficitFrentesQueryDto extends ReporteDeficitQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'mineraId debe ser un UUID v4 válido' })
  mineraId?: string;

  @IsOptional()
  @IsEnum(EstadoFrenteTrabajo, { message: 'estado debe ser PLANIFICADO, ACTIVO o CERRADO' })
  estado?: EstadoFrenteTrabajo;
}
