import { PaginaNotificacionesDto } from './pagina-notificaciones.dto';
import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Query, UseGuards, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { MobileSelfAccessGuard } from '../common/guards/mobile-self-access.guard';
import { MobileService } from './mobile.service';
import { RolUsuario } from '@prisma/client';

@Controller('api/v1/mobile')
@UseGuards(RolesGuard, MobileSelfAccessGuard)
@Roles(RolUsuario.TRABAJADOR)
export class MobileController {
  constructor(private readonly mobileService: MobileService) {}

  @Get('mi-estado')
  async miEstado(@Req() request: Request & { trabajadorIdSeguro: string }) {
    return this.mobileService.obtenerMiEstado(request.trabajadorIdSeguro);
  }

  @Get('mis-notificaciones')
  async misNotificaciones(@Req() request: Request & { trabajadorIdSeguro: string }, @Query() pagina: PaginaNotificacionesDto) {
    return this.mobileService.obtenerMisNotificaciones(request.trabajadorIdSeguro, pagina);
  }

  @Patch('mis-notificaciones/:id/leida')
  @HttpCode(204)
  marcarLeida(@Req() request: Request & { trabajadorIdSeguro: string }, @Param('id', ParseUUIDPipe) id: string) {
    return this.mobileService.marcarNotificacionLeida(request.trabajadorIdSeguro, id);
  }
}
