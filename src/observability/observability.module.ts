import { Module } from '@nestjs/common';
import { StructuredLoggingInterceptor } from './logging.interceptor';

@Module({
  providers: [StructuredLoggingInterceptor],
  exports: [StructuredLoggingInterceptor],
})
export class ObservabilityModule {}
