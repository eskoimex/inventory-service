import { Controller, Post, Patch, Body, Param, Get, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { CreateStockItemDto } from './dto/create-stock-item.dto';
import { UpdateStockItemDto } from './dto/update-stock-item.dto';
import { TenantGuard } from '../tenant/tenant.guard';
import { TenantId } from '../tenant/tenant.decorator';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';

@ApiTags('Inventory')
@ApiBearerAuth('tenant-id')
@UseGuards(TenantGuard)
@UseInterceptors(TransformInterceptor)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post('items')
  @ApiOperation({ summary: 'Create a new stock item for the tenant' })
  async createItem(@TenantId() tenantId: string, @Body() dto: CreateStockItemDto) {
    return this.inventoryService.createStockItem(tenantId, dto);
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Update an existing stock item' })
  async updateItem(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateStockItemDto,
  ) {
    return this.inventoryService.updateStockItem(tenantId, id, dto);
  }

  @Get('levels')
  @ApiOperation({ summary: 'Get current stock levels for the location' })
  async getLevels(@TenantId() tenantId: string) {
    return this.inventoryService.getCurrentLevels(tenantId);
  }

  @Get('items')
  @ApiOperation({ summary: 'List all stock items for the tenant' })
  async listItems(@TenantId() tenantId: string) {
    return this.inventoryService.listStockItems(tenantId);
  }
}
