import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CuentasTrabajadoresController } from './cuentas-trabajadores.controller';
import { CuentasTrabajadoresService } from './cuentas-trabajadores.service';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: { algorithm: 'HS256', expiresIn: '8h' },
      }),
    }),
  ],
  controllers: [AuthController, CuentasTrabajadoresController],
  providers: [AuthService, JwtStrategy, CuentasTrabajadoresService],
  exports: [JwtModule],
})
export class AuthModule {}
