import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { ConvoyesService } from './convoyes.service';

class CrearConvoyDto {
  @IsOptional()
  @IsUUID()
  empresaId?: string;

  @IsString()
  @Matches(/\S/)
  codigo: string;

  @IsUUID()
  mineraId: string;
}

class MiembroConvoyDto {
  @IsUUID()
  trabajadorId: string;
}

@Controller('api/v1/convoyes')
@UseGuards(RolesGuard)
@Roles('OPERACIONES', 'GERENCIA', 'SUPER_ADMIN')
export class ConvoyesController {
  constructor(private readonly convoyes: ConvoyesService) {}

  @Post()
  crear(@Body() datos: CrearConvoyDto, @CurrentUser() actor: JwtPayload) {
    return this.convoyes.crear(datos.codigo.trim(), datos.mineraId, actor, datos.empresaId);
  }

  @Get()
  listar(@CurrentUser() actor: JwtPayload) {
    return this.convoyes.listar(actor);
  }

  @Get(':id/miembros')
  miembros(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: JwtPayload) {
    return this.convoyes.miembros(id, actor);
  }

  @Post(':id/miembros')
  agregar(@Param('id', ParseUUIDPipe) id: string, @Body() datos: MiembroConvoyDto, @CurrentUser() actor: JwtPayload) {
    return this.convoyes.agregar(id, datos.trabajadorId, actor);
  }

  @Delete(':id/miembros/:trabajadorId')
  @HttpCode(204)
  quitar(@Param('id', ParseUUIDPipe) id: string, @Param('trabajadorId', ParseUUIDPipe) trabajadorId: string,
    @CurrentUser() actor: JwtPayload) {
    return this.convoyes.quitar(id, trabajadorId, actor);
  }
}
