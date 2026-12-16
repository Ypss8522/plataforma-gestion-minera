import { Controller, DynamicModule, Get, INestApplication, ModuleMetadata, Type, UseGuards } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, MetadataScanner, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { JwtPayload } from './common/decorators/current-user.decorator';
import { JwtStrategy } from './auth/jwt.strategy';
import { Public, IS_PUBLIC_KEY } from './common/decorators/public.decorator';
import { Roles, ROLES_KEY } from './common/decorators/roles.decorator';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { MobileSelfAccessGuard } from './common/guards/mobile-self-access.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { PrismaService } from './prisma/prisma.service';

// El inventario usa los módulos reales sin iniciar infraestructura ni requerir credenciales.
jest.mock('./common/validar-entorno', () => ({ validarEntorno: (entorno: unknown) => entorno }));

@Controller('pruebas')
class RutasPruebaController {
  @Get('publica')
  @Public()
  publica() { return { ok: true }; }

  @Get('sin-declaracion')
  sinDeclaracion() { return { ok: true }; }

  @Get('sin-roles')
  @Roles()
  sinRoles() { return { ok: true }; }

  @Get('mobile')
  @Roles('TRABAJADOR')
  @UseGuards(MobileSelfAccessGuard)
  mobile() { return { ok: true }; }
}

describe('Autorización HTTP global', () => {
  const scanner = new MetadataScanner();
  const reflector = new Reflector();
  const secreto = 'jwt-de-prueba-local';
  const jwt = new JwtService({ secret: secreto });
  let AppModule: Type;
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    // Esta suite usa actores ficticios y verifica los permisos posteriores a la validación de sesión.
    jest.spyOn(JwtStrategy.prototype, 'validate').mockImplementation(async (actor) => actor as JwtPayload);
    ({ AppModule } = await import('./app.module'));
    const providers: ModuleMetadata['providers'] = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AppModule);
    const guards = (providers ?? []).filter((provider) =>
      typeof provider === 'object' && 'provide' in provider && provider.provide === APP_GUARD
      && 'useClass' in provider && [JwtAuthGuard, RolesGuard].some((guard) => guard === provider.useClass));
    expect(guards).toEqual([
      { provide: APP_GUARD, useClass: JwtAuthGuard },
      { provide: APP_GUARD, useClass: RolesGuard },
    ]);
    const modulo = await Test.createTestingModule({
      controllers: [RutasPruebaController],
      providers: [...guards, JwtStrategy, { provide: PrismaService, useValue: {} }, { provide: ConfigService, useValue: { get: () => secreto } }],
    }).compile();
    app = modulo.createNestApplication();
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()) + '/pruebas';
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await app?.close();
  });

  it('exige una declaración de acceso válida en todas las rutas de los módulos de la API', async () => {
    const visitados = new Set<Type | DynamicModule>();
    const incumplen: string[] = [];
    let rutas = 0;
    async function revisar(importacion: NonNullable<ModuleMetadata['imports']>[number]) {
      const modulo = await importacion;
      if ('forwardRef' in modulo) return revisar(modulo.forwardRef());
      if (visitados.has(modulo)) return;
      visitados.add(modulo);
      const clase = typeof modulo === 'function' ? modulo : modulo.module;
      const controllers: Type[] = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, clase) ?? [];
      for (const controller of controllers.concat(typeof modulo === 'function' ? [] : modulo.controllers ?? [])) {
        for (const nombre of scanner.getAllMethodNames(controller.prototype)) {
          const metodo: (...args: never[]) => unknown = controller.prototype[nombre];
          if (!Reflect.hasMetadata(METHOD_METADATA, metodo)) continue;
          rutas++;
          const destinos = [metodo, controller];
          const publica = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, destinos) === true;
          const roles = reflector.getAllAndOverride<readonly string[]>(ROLES_KEY, destinos);
          if (publica === Boolean(roles?.length)) incumplen.push(controller.name + '.' + nombre);
        }
      }

      const imports: NonNullable<ModuleMetadata['imports']> = Reflect.getMetadata(MODULE_METADATA.IMPORTS, clase) ?? [];
      for (const hijo of imports.concat(typeof modulo === 'function' ? [] : modulo.imports ?? [])) {
        await revisar(hijo);
      }
    }

    await revisar(AppModule);
    expect(rutas).toBeGreaterThan(0);
    expect(incumplen).toEqual([]);
  });

  it.each([
    ['/publica', undefined, undefined, 200],
    ['/sin-declaracion', undefined, undefined, 401],
    ['/sin-declaracion', 'TRABAJADOR', 'titular', 403],
    ['/sin-declaracion', 'SUPER_ADMIN', undefined, 403],
    ['/sin-roles', 'SUPER_ADMIN', undefined, 403],
    ['/mobile', 'RRHH', 'titular', 403],
    ['/mobile', 'TRABAJADOR', undefined, 403],
    ['/mobile?trabajadorId=ajeno', 'TRABAJADOR', 'titular', 403],
    ['/mobile?trabajadorId=titular', 'TRABAJADOR', 'titular', 200],
  ])('responde en %s con rol %s, titular %s y HTTP %i', async (ruta, rol, trabajadorId, esperado) => {
    const headers = rol ? { authorization: 'Bearer ' + jwt.sign({ rol, trabajadorId }) } : undefined;
    const respuesta = await fetch(base + ruta, { headers });
    await respuesta.text();
    expect(respuesta.status).toBe(esperado);
  });
});
