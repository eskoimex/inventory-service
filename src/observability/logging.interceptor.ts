import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Logger } from 'nestjs-pino';
import { randomUUID } from 'crypto';

@Injectable()
export class StructuredLoggingInterceptor implements NestInterceptor {
  constructor(private readonly logger: Logger) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const tenantId = request.tenantId || 'unknown';
    const requestId = request.headers['x-request-id'] || randomUUID();
    const startTime = Date.now();
    const { method, url, body, ip } = request;

    // Inject request ID into response headers for tracing
    const response = context.switchToHttp().getResponse();
    response.setHeader('X-Request-ID', requestId);

    return next.handle().pipe(
      tap({
        next: (data) => {
          const latency = Date.now() - startTime;
          this.logger.log({
            type: 'structured_access_log',
            request_id: requestId,
            tenant_id: tenantId,
            endpoint: url,
            http_method: method,
            latency_ms: latency,
            outcome: 'success',
            status_code: response.statusCode || 200,
            movement_type: body?.type,
            item_id: body?.itemId,
            quantity_requested: body?.quantity,
            user_agent: request.headers['user-agent'],
            client_ip: ip,
            timestamp: new Date().toISOString(),
          }, 'Stock movement recorded successfully');
        },
        error: (error) => {
          const latency = Date.now() - startTime;
          this.logger.error({
            type: 'structured_access_log',
            request_id: requestId,
            tenant_id: tenantId,
            endpoint: url,
            http_method: method,
            latency_ms: latency,
            outcome: 'error',
            status_code: error.status || 500,
            error_code: error.code || 'INTERNAL_ERROR',
            error_message: error.message,
            movement_type: body?.type,
            item_id: body?.itemId,
            quantity_requested: body?.quantity,
            user_agent: request.headers['user-agent'],
            client_ip: ip,
            timestamp: new Date().toISOString(),
          }, 'Stock movement failed');
        },
      }),
    );
  }
}
