import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AggregateService {
  constructor(private readonly prisma: PrismaService) {}

  async getAggregateLevels(parentTenantId: string) {
    // RLS policy automatically allows parent to see children data
    return this.prisma.withTenant(parentTenantId, (prisma) =>
      prisma.inventory.findMany({
        where: {
          tenant: { parentId: parentTenantId },
        },
        include: {
          item: { select: { sku: true, name: true, unit: true, category: true } },
          tenant: { select: { id: true, name: true } },
        },
        orderBy: [{ tenant: { name: 'asc' } }, { item: { sku: 'asc' } }],
      }),
    );
  }

  async getAggregateMovements(parentTenantId: string) {
    return this.prisma.withTenant(parentTenantId, (prisma) =>
      prisma.stockMovement.findMany({
        where: {
          tenant: { parentId: parentTenantId },
        },
        include: {
          item: { select: { sku: true, name: true, unit: true } },
          tenant: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
    );
  }
}
