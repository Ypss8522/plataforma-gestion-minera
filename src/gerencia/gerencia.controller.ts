import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { RolUsuario } from '@prisma/client';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { GerenciaService } from './gerencia.service';
import { ReportesQueryDto } from './reportes-query.dto';

@Controller('api/v1/reportes')
@UseGuards(RolesGuard)
@Roles(RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
export class GerenciaController {
  constructor(private readonly gerenciaService: GerenciaService) {}

  @Get('personal-100-porciento')
  personal100(@Query() filtros: ReportesQueryDto, @CurrentUser() actor: JwtPayload) {
    return this.gerenciaService.reportePersonal100(filtros, actor);
  }

  @Get('lead-time-habilitacion')
  leadTime(@Query() filtros: ReportesQueryDto, @CurrentUser() actor: JwtPayload) {
    return this.gerenciaService.reporteLeadTime(filtros, actor);
  }
}
