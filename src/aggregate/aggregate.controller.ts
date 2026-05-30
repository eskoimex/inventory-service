import { Controller, Get, UseGuards, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AggregateService } from './aggregate.service';
import { TenantGuard } from '../tenant/tenant.guard';
import { TenantId, Tenant } from '../tenant/tenant.decorator';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';
import { UseInterceptors } from '@nestjs/common';

@ApiTags('Aggregate Views')
@ApiBearerAuth('tenant-id')
@UseGuards(TenantGuard)
@UseInterceptors(TransformInterceptor)
@Controller('inventory/aggregate')
export class AggregateController {
  constructor(private readonly aggregateService: AggregateService) {}

  @Get('levels')
  @ApiOperation({ summary: 'Aggregate inventory levels across all child locations (parent only)' })
  async getAggregateLevels(@TenantId() tenantId: string, @Tenant() tenant: any) {
    if (tenant.type !== 'PARENT_ACCOUNT') {
      throw new ForbiddenException('Only parent accounts can access aggregate views');
    }
    return this.aggregateService.getAggregateLevels(tenantId);
  }

  @Get('movements')
  @ApiOperation({ summary: 'Aggregate stock movements across all child locations (parent only)' })
  async getAggregateMovements(@TenantId() tenantId: string, @Tenant() tenant: any) {
    if (tenant.type !== 'PARENT_ACCOUNT') {
      throw new ForbiddenException('Only parent accounts can access aggregate views');
    }
    return this.aggregateService.getAggregateMovements(tenantId);
  }
}
