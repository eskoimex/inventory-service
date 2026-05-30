import { Controller, Post, Body, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { StockMovementService } from './stock-movement.service';
import { CreateMovementDto } from './dto/create-movement.dto';
import { MovementQueryDto } from './dto/movement-query.dto';
import { TenantGuard } from '../tenant/tenant.guard';
import { TenantId } from '../tenant/tenant.decorator';
import { StructuredLoggingInterceptor } from '../observability/logging.interceptor';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';

@ApiTags('Stock Movements')
@ApiBearerAuth('tenant-id')
@UseGuards(TenantGuard)
@UseInterceptors(TransformInterceptor)
@Controller('inventory/movements')
export class StockMovementController {
  constructor(private readonly movementService: StockMovementService) {}

  @Post()
  @UseInterceptors(StructuredLoggingInterceptor)
  @ApiOperation({ summary: 'Record a stock movement (sale, restock, waste)' })
  async recordMovement(@TenantId() tenantId: string, @Body() dto: CreateMovementDto) {
    return this.movementService.recordMovement(tenantId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Query stock movements for the tenant' })
  async queryMovements(@TenantId() tenantId: string, @Query() query: MovementQueryDto) {
    return this.movementService.queryMovements(tenantId, query);
  }
}
