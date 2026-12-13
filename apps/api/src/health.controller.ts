import { Controller, Get } from '@nestjs/common';
import type { ServiceStatusReport } from '@bookkaro/contracts';
import { loadApiConfig } from './config.js';

@Controller('health')
export class HealthController {
  @Get()
  getHealth(): ServiceStatusReport {
    const config = loadApiConfig();
    return {
      service: '@bookkaro/api',
      version: '0.1.0',
      environment: config.appEnv,
      status: 'ok',
      timestampUtc: new Date().toISOString(),
      capabilities: {
        databaseConfigured: config.databaseConfigured,
        authConfigured: config.authConfigured,
        bookingEngineOperational: false,
        outboxWorkerOperational: false,
      },
      note: 'Milestone 1 API foundation only. Booking, scheduling, auth, and billing endpoints are not yet implemented.',
    };
  }
}
