import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { RolUsuario } from '@prisma/client';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { MatrizCumplimientoService } from './matriz-cumplimiento.service';
import { CandidatoCargoQueryDto } from './dto/candidato-cargo-query.dto';

/**
 * SCRUM-15 — Endpoint candidato-cargo (¿cumple al 100%?).
 *
 * Permite a OPERACIONES y GERENCIA (además de RRHH y SUPER_ADMIN)
 * verificar rápidamente si un candidato cumple todos los requisitos obligatorios
 * para un cargo en una minera, indicando cumple/no cumple (booleano) y detallando
 * los requisitos faltantes o próximos a vencer.
 */
@Controller('api/v1')
@UseGuards(RolesGuard)
export class CandidatoCargoController {
  constructor(private readonly matrizCumplimientoService: MatrizCumplimientoService) {}

  @Get(['candidato-cargo', 'reportes/candidato-cargo'])
  @Roles(
    RolUsuario.OPERACIONES,
    RolUsuario.GERENCIA,
    RolUsuario.RRHH,
    RolUsuario.SUPER_ADMIN,
    RolUsuario.TRABAJADOR,
  )
  @Header('Cache-Control', 'no-store')
  evaluarCandidato(
    @Query() query: CandidatoCargoQueryDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.matrizCumplimientoService.evaluarCandidatoCargo({
      trabajadorId: query.trabajadorId,
      mineraId: query.mineraId,
      cargoId: query.cargoId,
      actor,
    });
  }
}
