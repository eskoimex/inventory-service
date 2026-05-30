import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    const start = Date.now();
    await this.prisma.$queryRaw`SELECT 1`;
    const latency = Date.now() - start;
    return {
      status: 'ok',
      service: 'inventory-service',
      database: 'connected',
      db_latency_ms: latency,
      timestamp: new Date().toISOString(),
    };
  }
}
