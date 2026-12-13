import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async withRlsContext<T>(
    params: { rol: string; trabajadorId?: string | null; empresaId?: string | null },
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    opciones?: { timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT set_config('app.rol', ${params.rol}, true),
               set_config('app.trabajador_id', ${params.trabajadorId ?? ''}, true),
               set_config('app.empresa_id', ${params.empresaId ?? ''}, true)
      `;
      return fn(tx);
    }, opciones);
  }
}
