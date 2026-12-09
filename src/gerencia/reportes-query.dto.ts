import { BadRequestException } from '@nestjs/common';
import { IsDateString, IsOptional, IsUUID, Matches } from 'class-validator';

const DIA_MS = 86_400_000;
export const ZONA_REPORTES = 'America/Lima';

export class ReportesQueryDto {
  @IsOptional()
  @IsUUID()
  mineraId?: string;

  @IsOptional()
  @IsUUID()
  cargoId?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  desde?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  hasta?: string;
}

export function rangoReportes(filtros: ReportesQueryDto) {
  const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA_REPORTES }).format(new Date());
  const hasta = filtros.hasta ?? hoy;
  const hastaMs = Date.parse(hasta);
  const desde = filtros.desde ?? new Date(hastaMs - 29 * DIA_MS).toISOString().slice(0, 10);

  if (desde > hasta || hasta > hoy || desde < '0001-01-01' || hastaMs - Date.parse(desde) >= 366 * DIA_MS) {
    throw new BadRequestException('El rango debe ser ascendente, de hasta 366 días y sin fechas futuras.');
  }
  return { desde, hasta };
}
