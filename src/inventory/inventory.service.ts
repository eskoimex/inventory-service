import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateStockItemDto } from './dto/create-stock-item.dto';
import { UpdateStockItemDto } from './dto/update-stock-item.dto';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async createStockItem(tenantId: string, dto: CreateStockItemDto) {
    return this.prisma.withTenant(tenantId, async (prisma) => {
      const existing = await prisma.stockItem.findUnique({
        where: { tenantId_sku: { tenantId, sku: dto.sku } },
      });
      if (existing) {
        throw new ConflictException(`SKU ${dto.sku} already exists for this tenant`);
      }
      return prisma.stockItem.create({
        data: { ...dto, tenantId },
      });
    });
  }

  async updateStockItem(tenantId: string, id: string, dto: UpdateStockItemDto) {
    return this.prisma.withTenant(tenantId, async (prisma) => {
      const item = await prisma.stockItem.findFirst({
        where: { id, tenantId },
      });
      if (!item) throw new NotFoundException('Stock item not found');
      return prisma.stockItem.update({
        where: { id },
        data: dto,
      });
    });
  }

  async getCurrentLevels(tenantId: string) {
    return this.prisma.withTenant(tenantId, (prisma) =>
      prisma.inventory.findMany({
        where: { tenantId },
        include: { item: true },
        orderBy: { updatedAt: 'desc' },
      }),
    );
  }

  async listStockItems(tenantId: string) {
    return this.prisma.withTenant(tenantId, (prisma) =>
      prisma.stockItem.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }
}
