import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { PrismaModule } from './prisma/prisma.module';
import { TenantModule } from './tenant/tenant.module';
import { InventoryModule } from './inventory/inventory.module';
import { StockMovementModule } from './stock-movement/stock-movement.module';
import { AggregateModule } from './aggregate/aggregate.module';
import { ObservabilityModule } from './observability/observability.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL || 'info',
        redact: ['req.headers.authorization', 'req.headers["x-api-key"]'],
        serializers: {
          req: (req) => ({
            id: req.id,
            method: req.method,
            url: req.url,
            headers: {
              'user-agent': req.headers['user-agent'],
              'x-tenant-id': req.headers['x-tenant-id'],
              'x-request-id': req.headers['x-request-id'],
            },
          }),
          res: (res) => ({
            statusCode: res.statusCode,
          }),
        },
      },
    }),
    PrismaModule,
    TenantModule,
    InventoryModule,
    StockMovementModule,
    AggregateModule,
    ObservabilityModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
