import {
  ArgumentsHost, BadRequestException, Body, Catch, Controller, Header, HttpCode, Logger, Param, ParseUUIDPipe,
  Post, UseFilters,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { Throttle, ThrottlerException } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, ValidateIf } from 'class-validator';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { SIN_CORREO } from './acceso-trabajador';
import { CuentasTrabajadoresService } from './cuentas-trabajadores.service';

export class AltaCuentaTrabajadorDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @ValidateIf((_, valor) => valor !== SIN_CORREO)
  @IsEmail()
  @MaxLength(254)
  correoAcceso: string;
}

class CodigoAccesoDto {
  @IsString()
  @MaxLength(128)
  codigo: string;

  @IsString()
  @MaxLength(128)
  password: string;
}

@Catch(BadRequestException, ThrottlerException)
class RegistrarRechazoDeCodigo extends BaseExceptionFilter {
  private readonly log = new Logger(CuentasTrabajadoresController.name);

  constructor(adapter: HttpAdapterHost) {
    super(adapter.httpAdapter);
  }

  catch(error: BadRequestException | ThrottlerException, host: ArgumentsHost) {
    if (error instanceof ThrottlerException) {
      this.log.warn('Acceso de trabajador rechazado por límite de intentos.');
    } else {
      const respuesta = error.getResponse();
      if (typeof respuesta === 'object' && 'message' in respuesta && Array.isArray(respuesta.message)) {
        this.log.warn('Acceso de trabajador rechazado por formato inválido.');
      }
    }
    super.catch(error, host);
  }
}

@Controller('api/v1')
export class CuentasTrabajadoresController {
  constructor(private readonly cuentas: CuentasTrabajadoresService) {}

  @Post('trabajadores/:id/cuenta')
  @Roles('RRHH', 'SUPER_ADMIN')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  crear(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AltaCuentaTrabajadorDto, @CurrentUser() actor: JwtPayload) {
    return this.cuentas.emitir(id, actor, dto);
  }

  @Post('trabajadores/:id/cuenta/recuperar')
  @Roles('RRHH', 'SUPER_ADMIN')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  recuperar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: JwtPayload) {
    return this.cuentas.emitir(id, actor, 'recuperar');
  }

  @Post('auth/acceso-trabajador')
  @Public()
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseFilters(RegistrarRechazoDeCodigo)
  cambiarClave(@Body() dto: CodigoAccesoDto) {
    return this.cuentas.cambiarConCodigo(dto.codigo, dto.password);
  }
}
