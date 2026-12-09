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
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { OperacionesService } from './operaciones.service';
import { AgregarMiembroDto } from './dto/agregar-miembro.dto';
import { CrearFrenteTrabajoDto } from './dto/crear-frente-trabajo.dto';
import { ActualizarFrenteTrabajoDto } from './dto/actualizar-frente-trabajo.dto';
import { FiltrarFrentesDto } from './dto/filtrar-frentes.dto';
import { ActualizarMiembroDto } from './dto/actualizar-miembro.dto';
import { CrearRequerimientoFrenteDto } from './dto/crear-requerimiento-frente.dto';
import { ActualizarRequerimientoFrenteDto } from './dto/actualizar-requerimiento-frente.dto';
import {
  ReporteDeficitFrentesQueryDto,
  ReporteDeficitQueryDto,
} from './dto/reporte-deficit-query.dto';
import { RolUsuario } from '@prisma/client';

@Controller('api/v1')
@UseGuards(RolesGuard)
export class OperacionesController {
  constructor(private readonly operacionesService: OperacionesService) {}

  // ----------------------------------------------------
  // FRENTES DE TRABAJO (CRUD)
  // ----------------------------------------------------

  @Post('frentes-trabajo')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  @HttpCode(HttpStatus.CREATED)
  async crearFrenteTrabajo(@Body() dto: CrearFrenteTrabajoDto) {
    return this.operacionesService.crearFrenteTrabajo(dto);
  }

  @Get('frentes-trabajo')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async listarFrentesTrabajo(@Query() filtros: FiltrarFrentesDto) {
    return this.operacionesService.listarFrentesTrabajo(filtros);
  }

  // Ruta estática declarada antes de :id para evitar colisión de enrutamiento
  @Get('frentes-trabajo/reporte-deficit')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async obtenerReporteDeficitFrentes(@Query() query: ReporteDeficitFrentesQueryDto) {
    return this.operacionesService.obtenerReporteDeficitFrentes(query);
  }

  @Get('frentes-trabajo/:id')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async obtenerFrenteTrabajo(@Param('id') id: string) {
    return this.operacionesService.obtenerFrenteTrabajo(id);
  }

  @Patch('frentes-trabajo/:id')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  async actualizarFrenteTrabajo(
    @Param('id') id: string,
    @Body() dto: ActualizarFrenteTrabajoDto,
  ) {
    return this.operacionesService.actualizarFrenteTrabajo(id, dto);
  }

  @Delete('frentes-trabajo/:id')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  async eliminarFrenteTrabajo(@Param('id') id: string) {
    return this.operacionesService.eliminarFrenteTrabajo(id);
  }

  // ----------------------------------------------------
  // MIEMBROS DE FRENTE DE TRABAJO
  // ----------------------------------------------------

  @Get('frentes-trabajo/:id/miembros')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async listarMiembrosFrente(@Param('id') frenteTrabajoId: string) {
    return this.operacionesService.listarMiembrosFrente(frenteTrabajoId);
  }

  @Post('frentes-trabajo/:id/miembros')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  @HttpCode(HttpStatus.CREATED)
  async agregarMiembro(
    @Param('id') frenteTrabajoId: string,
    @Body() dto: AgregarMiembroDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.operacionesService.agregarMiembro(frenteTrabajoId, dto, actor);
  }

  @Patch('frentes-trabajo/:id/miembros/:miembroId')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  async actualizarMiembro(
    @Param('id') frenteTrabajoId: string,
    @Param('miembroId') miembroId: string,
    @Body() dto: ActualizarMiembroDto,
  ) {
    return this.operacionesService.actualizarMiembroFrente(frenteTrabajoId, miembroId, dto);
  }

  @Delete('frentes-trabajo/:id/miembros/:miembroId')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  async removerMiembro(
    @Param('id') frenteTrabajoId: string,
    @Param('miembroId') miembroId: string,
  ) {
    return this.operacionesService.removerMiembroFrente(frenteTrabajoId, miembroId);
  }

  // ----------------------------------------------------
  // TRAZABILIDAD Y OVERRIDES
  // ----------------------------------------------------

  @Get('frentes-trabajo/:id/overrides')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async obtenerHistorialOverrides(@Param('id') frenteTrabajoId: string) {
    return this.operacionesService.obtenerHistorialOverrides(frenteTrabajoId);
  }

  // ----------------------------------------------------
  // REQUERIMIENTOS POR ROL/TAG Y REPORTE DE DÉFICIT (SCRUM-20)
  // ----------------------------------------------------

  @Get('frentes-trabajo/:id/requerimientos')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async listarRequerimientosFrente(@Param('id') frenteTrabajoId: string) {
    return this.operacionesService.listarRequerimientosFrente(frenteTrabajoId);
  }

  @Post('frentes-trabajo/:id/requerimientos')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  @HttpCode(HttpStatus.CREATED)
  async crearRequerimientoFrente(
    @Param('id') frenteTrabajoId: string,
    @Body() dto: CrearRequerimientoFrenteDto,
  ) {
    return this.operacionesService.crearRequerimientoFrente(frenteTrabajoId, dto);
  }

  @Patch('frentes-trabajo/:id/requerimientos/:requerimientoId')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  async actualizarRequerimientoFrente(
    @Param('id') frenteTrabajoId: string,
    @Param('requerimientoId') requerimientoId: string,
    @Body() dto: ActualizarRequerimientoFrenteDto,
  ) {
    return this.operacionesService.actualizarRequerimientoFrente(
      frenteTrabajoId,
      requerimientoId,
      dto,
    );
  }

  @Delete('frentes-trabajo/:id/requerimientos/:requerimientoId')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.SUPER_ADMIN, RolUsuario.GERENCIA)
  async eliminarRequerimientoFrente(
    @Param('id') frenteTrabajoId: string,
    @Param('requerimientoId') requerimientoId: string,
  ) {
    return this.operacionesService.eliminarRequerimientoFrente(frenteTrabajoId, requerimientoId);
  }

  @Get('frentes-trabajo/:id/reporte-deficit')
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async obtenerReporteDeficitFrente(
    @Param('id') frenteTrabajoId: string,
    @Query() query: ReporteDeficitQueryDto,
  ) {
    return this.operacionesService.obtenerReporteDeficitFrente(frenteTrabajoId, query);
  }

  // ----------------------------------------------------
  // OTROS ENDPOINTS EXISTENTES
  // ----------------------------------------------------

  @Get(['operaciones/trabajadores/buscar-por-competencia', 'trabajadores/buscar-por-competencia'])
  @Roles(RolUsuario.OPERACIONES, RolUsuario.RRHH, RolUsuario.GERENCIA, RolUsuario.SUPER_ADMIN)
  async buscarPorCompetencia(
    @Query('tag') tag: string | string[],
    @Query('mineraId') mineraId: string,
    @Query('soloDisponibles100') soloDisponibles100 = 'true',
    @Query('cantidadRequerida') cantidadRequerida?: string,
  ) {
    const tags = Array.isArray(tag) ? tag : [tag];
    return this.operacionesService.buscarPorCompetencia({
      tags,
      mineraId,
      soloDisponibles100: soloDisponibles100 !== 'false',
      cantidadRequerida: cantidadRequerida ? parseInt(cantidadRequerida, 10) : undefined,
    });
  }
}
