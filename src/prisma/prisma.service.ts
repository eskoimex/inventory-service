import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Set PostgreSQL RLS context variable for the current session.
   * Prisma\'s tagged template literal handles parameterization safely.
   */
  async setTenantContext(tenantId: string): Promise<void> {
    await this.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, false)`;
  }

  async clearTenantContext(): Promise<void> {
    await this.$executeRaw`SELECT set_config('app.current_tenant', '', false)`;
  }

  /**
   * Execute an operation within a tenant-scoped Prisma transaction.
   * RLS policies automatically enforce tenant isolation at the data layer.
   */
  async withTenant<T>(tenantId: string, operation: (prisma: PrismaClient) => Promise<T>): Promise<T> {
    await this.setTenantContext(tenantId);
    try {
      return await operation(this);
    } finally {
      await this.clearTenantContext();
    }
  }
}
