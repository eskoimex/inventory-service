import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Decimal } from '@prisma/client/runtime/library';

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(map((data) => this.transform(data)));
  }

  private transform(data: any): any {
    if (data instanceof Decimal) {
      return data.toNumber();
    }
    if (Array.isArray(data)) {
      return data.map((item) => this.transform(item));
    }
    if (data !== null && typeof data === 'object') {
      const result: Record<string, any> = {};
      for (const key of Object.keys(data)) {
        result[key] = this.transform(data[key]);
      }
      return result;
    }
    return data;
  }
}
