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
    fn: (tx: any) => Promise<T>,
    opciones?: { timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL app.rol = '${params.rol}'`);
      if (params.trabajadorId) {
        await tx.$executeRawUnsafe(`SET LOCAL app.trabajador_id = '${params.trabajadorId}'`);
      }
      if (params.empresaId) {
        await tx.$executeRawUnsafe(`SET LOCAL app.empresa_id = '${params.empresaId}'`);
      }
      return fn(tx);
    }, opciones);
  }
}
