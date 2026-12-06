import { IsEnum, IsInt, IsOptional, IsUUID, Min, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';
import { RolEnFrente } from '@prisma/client';

export class ActualizarRequerimientoFrenteDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'tagId debe ser un UUID v4 válido' })
  tagId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsEnum(RolEnFrente, { message: 'rolEnFrente debe ser LIDER o AYUDANTE' })
  rolEnFrente?: RolEnFrente | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'cantidadRequerida debe ser un número entero' })
  @Min(1, { message: 'cantidadRequerida debe ser al menos 1' })
  cantidadRequerida?: number;
}
