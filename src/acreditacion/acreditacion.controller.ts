import { Body, Controller, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { RolUsuario } from '@prisma/client';
import { AcreditacionService } from './acreditacion.service';
import { CrearDocumentoDto } from './dto/crear-documento.dto';
import { RecalculoScheduler } from './schedulers/recalculo.scheduler';
import { RUTA_DOCUMENTOS } from './constants/documentos.constants';
import { ParsearCargaDocumentoInterceptor } from './parsear-carga-documento.interceptor';

@Controller(RUTA_DOCUMENTOS)
@UseGuards(RolesGuard)
export class AcreditacionController {
  constructor(
    private readonly acreditacionService: AcreditacionService,
    private readonly recalculoScheduler: RecalculoScheduler,
  ) {}

  @Post()
  @Roles(RolUsuario.RRHH, RolUsuario.OPERACIONES, RolUsuario.TRABAJADOR, RolUsuario.SUPER_ADMIN)
  @UseInterceptors(ParsearCargaDocumentoInterceptor)
  async crear(@Body() dto: CrearDocumentoDto, @CurrentUser() actor: JwtPayload) {
    return this.acreditacionService.crearDocumento(dto, actor);
  }

  @Post('recalculo-diario')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async dispararRecalculoDiario() {
    return this.recalculoScheduler.encolarRecalculoDiario();
  }
}
