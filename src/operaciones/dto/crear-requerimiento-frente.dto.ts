import { IsEnum, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { RolEnFrente } from '@prisma/client';

export class CrearRequerimientoFrenteDto {
  @IsOptional()
  @IsUUID('4', { message: 'tagId debe ser un UUID v4 válido' })
  tagId?: string;

  @IsOptional()
  @IsEnum(RolEnFrente, { message: 'rolEnFrente debe ser LIDER o AYUDANTE' })
  rolEnFrente?: RolEnFrente;

  @Type(() => Number)
  @IsInt({ message: 'cantidadRequerida debe ser un número entero' })
  @Min(1, { message: 'cantidadRequerida debe ser al menos 1' })
  cantidadRequerida!: number;
}
