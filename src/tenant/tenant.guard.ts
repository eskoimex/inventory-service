import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const tenantId = request.headers['x-tenant-id'];

    if (!tenantId || typeof tenantId !== 'string') {
      throw new ForbiddenException('X-Tenant-ID header is required');
    }

    // Validate UUID format roughly
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(tenantId)) {
      throw new ForbiddenException('Invalid tenant ID format');
    }

    // Verify tenant exists (bypasses RLS intentionally for guard validation)
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      throw new ForbiddenException('Tenant not found');
    }

    // TODO: Integrate JWT validation here to ensure user belongs to tenant
    // const user = request.user;
    // if (!user.tenantIds.includes(tenantId) && user.role !== 'SUPER_ADMIN') {
    //   throw new ForbiddenException('Access denied for this tenant');
    // }

    request.tenantId = tenantId;
    request.tenant = tenant;
    return true;
  }
}
