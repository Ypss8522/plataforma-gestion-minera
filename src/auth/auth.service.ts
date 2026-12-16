import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { correoDeIngreso } from './acceso-trabajador';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string) {
    const identificador = correoDeIngreso(email);
    const exacto = await this.prisma.usuario.findUnique({ where: { email: identificador } });
    const normalizado = identificador.toLowerCase();
    const usuario = exacto ?? (normalizado !== identificador
      ? await this.prisma.usuario.findUnique({ where: { email: normalizado } })
      : null);

    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException({
        error: { code: 'CREDENCIALES_INVALIDAS', message: 'Usuario o contraseña incorrectos.' },
      });
    }

    const passwordValido = await bcrypt.compare(password, usuario.passwordHash);
    if (!passwordValido) {
      throw new UnauthorizedException({
        error: { code: 'CREDENCIALES_INVALIDAS', message: 'Usuario o contraseña incorrectos.' },
      });
    }

    const payload = {
      usuarioId: usuario.id,
      versionSesion: usuario.versionSesion,
    };

    return {
      accessToken: await this.jwtService.signAsync(payload),
      usuario: {
        id: usuario.id, email: usuario.email, rol: usuario.rol,
        ...(['RRHH', 'SUPER_ADMIN'].includes(usuario.rol) && { empresaId: usuario.empresaId }),
      },
    };
  }
}
