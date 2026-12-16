import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      algorithms: ['HS256'],
      secretOrKey: config.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: { usuarioId?: string; versionSesion?: number }): Promise<JwtPayload> {
    if (!payload.usuarioId || !Number.isInteger(payload.versionSesion)) throw new UnauthorizedException();
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.usuarioId },
      select: { id: true, email: true, rol: true, empresaId: true, trabajadorId: true, activo: true, versionSesion: true },
    });
    if (!usuario?.activo || usuario.versionSesion !== payload.versionSesion) throw new UnauthorizedException();
    return {
      usuarioId: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      empresaId: usuario.empresaId,
      trabajadorId: usuario.trabajadorId,
    };
  }
}
