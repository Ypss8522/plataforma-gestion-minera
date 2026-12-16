import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient, RolUsuario } from '@prisma/client';

export const ROL_SISTEMA_NOTIFICACIONES = 'SISTEMA_NOTIFICACIONES';
const rolesRls = new Set<string>([...Object.values(RolUsuario), ROL_SISTEMA_NOTIFICACIONES]);

interface ContextoRls {
  rol: string;
  trabajadorId?: string | null;
  empresaId?: string | null;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async withRlsContext<T>(
    params: ContextoRls,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    opciones?: { timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    const { rol, trabajadorId, empresaId } = params;
    if (!rolesRls.has(rol)) throw new TypeError('Rol de contexto RLS inválido.');
    for (const id of [trabajadorId, empresaId]) {
      if (id != null && (typeof id !== 'string' || id.includes('\0'))) {
        throw new TypeError('Identificador de contexto RLS inválido.');
      }
    }

    return this.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT set_config('app.rol', ${rol}, true),
               set_config('app.trabajador_id', ${trabajadorId ?? ''}, true),
               set_config('app.empresa_id', ${empresaId ?? ''}, true)
      `;
      return fn(tx);
    }, opciones);
  }
}
