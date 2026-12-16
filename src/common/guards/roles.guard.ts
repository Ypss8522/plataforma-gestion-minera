import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolUsuario } from '@prisma/client';
import type { Request } from 'express';
import type { JwtPayload } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const requiredRoles = this.reflector.getAllAndOverride<readonly RolUsuario[]>(ROLES_KEY, targets);
    const { user } = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();

    if (!user || !requiredRoles?.some((rol) => rol === user.rol)) {
      throw new ForbiddenException({
        error: { code: 'ROL_NO_AUTORIZADO', message: 'Tu rol no tiene permiso para acceder a este recurso.' },
      });
    }
    return true;
  }
}
