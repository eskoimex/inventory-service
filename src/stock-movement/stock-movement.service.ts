import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMovementDto } from './dto/create-movement.dto';
import { MovementQueryDto } from './dto/movement-query.dto';
import { MovementType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

@Injectable()
export class StockMovementService {
  constructor(private readonly prisma: PrismaService) {}

  async recordMovement(tenantId: string, dto: CreateMovementDto) {
    return this.prisma.withTenant(tenantId, async (prisma) => {
      const item = await prisma.stockItem.findFirst({
        where: { id: dto.itemId, tenantId },
      });
      if (!item) throw new NotFoundException('Stock item not found');

      // Determine quantity delta: positive for restock, negative for sale/waste
      let delta = new Decimal(dto.quantity);
      if (dto.type === MovementType.SALE || dto.type === MovementType.WASTE) {
        delta = delta.negated();
      }

      const [movement, inventory] = await prisma.$transaction(async (tx) => {
        // Record movement
        const movement = await tx.stockMovement.create({
          data: {
            tenantId,
            itemId: dto.itemId,
            locationId: tenantId,
            type: dto.type,
            quantity: delta,
            unitCost: dto.unitCost ? new Decimal(dto.unitCost) : null,
            reference: dto.reference,
            notes: dto.notes,
          },
        });

        // Upsert inventory (atomic increment/decrement)
        const inventory = await tx.inventory.upsert({
          where: {
            tenantId_itemId_locationId: {
              tenantId,
              itemId: dto.itemId,
              locationId: tenantId,
            },
          },
          update: {
            quantity: { increment: delta.toNumber() },
          },
          create: {
            tenantId,
            itemId: dto.itemId,
            locationId: tenantId,
            quantity: delta,
          },
        });

        // Business rule: prevent negative inventory on sales
        if ((dto.type === MovementType.SALE || dto.type === MovementType.WASTE) && inventory.quantity.lessThan(0)) {
          throw new BadRequestException(
            `Insufficient stock for ${dto.type.toLowerCase()}. Current: ${inventory.quantity.plus(delta.negated())}, Requested: ${dto.quantity}`,
          );
        }

        return [movement, inventory];
      });

      return { movement, inventory };
    });
  }

  async queryMovements(tenantId: string, query: MovementQueryDto) {
    return this.prisma.withTenant(tenantId, (prisma) =>
      prisma.stockMovement.findMany({
        where: {
          tenantId,
          ...(query.itemId && { itemId: query.itemId }),
          ...(query.type && { type: query.type }),
          ...(query.from || query.to
            ? {
                createdAt: {
                  ...(query.from && { gte: new Date(query.from) }),
                  ...(query.to && { lte: new Date(query.to) }),
                },
              }
            : {}),
        },
        include: { item: { select: { sku: true, name: true, unit: true } } },
        orderBy: { createdAt: 'desc' },
        take: query.limit || 100,
        skip: query.offset || 0,
      }),
    );
  }
}
