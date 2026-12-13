import { CurrentUser, JwtPayload } from '../../common/decorators/current-user.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RolUsuario } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  ActualizarCargoDto,
  ActualizarDocumentoTipoDto,
  ActualizarMineraDto,
  ActualizarRequisitoMatrizDto,
  ConfigurarTemaMineraDto,
  CrearCargoDto,
  CrearDocumentoTipoDto,
  CrearMineraDto,
  HistorialMatrizQueryDto,
  ListarMatrizRequisitosQueryDto,
  PublicarVersionMatrizDto,
} from './matriz-config.dto';
import { MatrizConfigService } from './matriz-config.service';

@Controller('api/v1')
@UseGuards(RolesGuard)
export class MatrizConfigController {
  constructor(private readonly matrizConfigService: MatrizConfigService) {}

  // ----------------------------------------------------
  // MINERAS Y TEMA
  // ----------------------------------------------------

  @Get('mineras')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async listarMineras() {
    return this.matrizConfigService.listarMineras();
  }

  @Get('mineras/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async obtenerMinera(@Param('id') id: string) {
    return this.matrizConfigService.obtenerMinera(id);
  }

  @Post('mineras')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async crearMinera(@Body() dto: CrearMineraDto) {
    return this.matrizConfigService.crearMinera(dto);
  }

  @Patch('mineras/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async actualizarMinera(@Param('id') id: string, @Body() dto: ActualizarMineraDto) {
    return this.matrizConfigService.actualizarMinera(id, dto);
  }

  @Put('mineras/:id/tema')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async configurarTemaMinera(@Param('id') id: string, @Body() dto: ConfigurarTemaMineraDto) {
    return this.matrizConfigService.configurarTemaMinera(id, dto);
  }

  @Delete('mineras/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async eliminarMinera(@Param('id') id: string, @CurrentUser() actor: JwtPayload) {
    return this.matrizConfigService.eliminarMinera(id, actor);
  }

  // ----------------------------------------------------
  // CARGOS
  // ----------------------------------------------------

  @Get('cargos')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async listarCargos() {
    return this.matrizConfigService.listarCargos();
  }

  @Get('cargos/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async obtenerCargo(@Param('id') id: string) {
    return this.matrizConfigService.obtenerCargo(id);
  }

  @Post('cargos')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async crearCargo(@Body() dto: CrearCargoDto) {
    return this.matrizConfigService.crearCargo(dto);
  }

  @Patch('cargos/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async actualizarCargo(@Param('id') id: string, @Body() dto: ActualizarCargoDto) {
    return this.matrizConfigService.actualizarCargo(id, dto);
  }

  @Delete('cargos/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async eliminarCargo(@Param('id') id: string, @CurrentUser() actor: JwtPayload) {
    return this.matrizConfigService.eliminarCargo(id, actor);
  }

  // ----------------------------------------------------
  // TIPOS DE DOCUMENTO
  // ----------------------------------------------------

  @Get('documentos-tipo')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async listarDocumentosTipo() {
    return this.matrizConfigService.listarDocumentosTipo();
  }

  @Get('documentos-tipo/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async obtenerDocumentoTipo(@Param('id') id: string) {
    return this.matrizConfigService.obtenerDocumentoTipo(id);
  }

  @Post('documentos-tipo')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async crearDocumentoTipo(@Body() dto: CrearDocumentoTipoDto) {
    return this.matrizConfigService.crearDocumentoTipo(dto);
  }

  @Patch('documentos-tipo/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async actualizarDocumentoTipo(
    @Param('id') id: string,
    @Body() dto: ActualizarDocumentoTipoDto,
  ) {
    return this.matrizConfigService.actualizarDocumentoTipo(id, dto);
  }

  @Delete('documentos-tipo/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async eliminarDocumentoTipo(@Param('id') id: string, @CurrentUser() actor: JwtPayload) {
    return this.matrizConfigService.eliminarDocumentoTipo(id, actor);
  }

  // ----------------------------------------------------
  // MATRIZ DE REQUISITOS CON VERSIONADO
  // ----------------------------------------------------

  @Get('matriz-requisitos')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async listarMatrizRequisitos(@Query() query: ListarMatrizRequisitosQueryDto) {
    return this.matrizConfigService.listarMatrizRequisitos(query);
  }

  @Get('matriz-requisitos/historial')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN)
  async obtenerHistorialMatriz(@Query() query: HistorialMatrizQueryDto) {
    return this.matrizConfigService.obtenerHistorialMatriz(query);
  }

  @Post('matriz-requisitos')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async publicarVersionMatriz(@Body() dto: PublicarVersionMatrizDto) {
    return this.matrizConfigService.publicarVersionMatriz(dto);
  }

  @Put('matriz-requisitos')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async reemplazarVersionMatriz(@Body() dto: PublicarVersionMatrizDto) {
    return this.matrizConfigService.publicarVersionMatriz(dto);
  }

  @Patch('matriz-requisitos/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async actualizarRequisitoMatriz(
    @Param('id') id: string,
    @Body() dto: ActualizarRequisitoMatrizDto,
  ) {
    return this.matrizConfigService.actualizarRequisitoMatriz(id, dto);
  }

  @Delete('matriz-requisitos/:id')
  @Roles(RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async eliminarRequisitoMatriz(@Param('id') id: string) {
    return this.matrizConfigService.eliminarRequisitoMatriz(id);
  }
}
