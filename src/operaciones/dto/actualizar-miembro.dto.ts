import { IsEnum, IsOptional } from 'class-validator';
import { RolEnFrente, TipoAsignacion } from '@prisma/client';

export class ActualizarMiembroDto {
  @IsOptional()
  @IsEnum(RolEnFrente, { message: 'rolEnFrente debe ser LIDER o AYUDANTE' })
  rolEnFrente?: RolEnFrente;

  @IsOptional()
  @IsEnum(TipoAsignacion, { message: 'tipoAsignacion debe ser FIJO o INTERMITENTE' })
  tipoAsignacion?: TipoAsignacion;
}
