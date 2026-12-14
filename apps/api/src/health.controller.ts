import { DatabaseService } from './db/database.service.js';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { ServiceStatusReport } from '@bookkaro/contracts';
import { loadApiConfig } from './config.js';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get('ready')
  async readiness() {
    try {
      await this.db.query(
        'SELECT o.id,b.response_policy FROM bookkaro.booking_offers o JOIN bookkaro.branches b ON b.id=o.branch_id LEFT JOIN bookkaro.export_snapshots s ON false LIMIT 0',
      );
      if (!loadApiConfig().authConfigured) throw new Error();
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException(
        'Database, migrations or auth configuration unavailable.',
      );
    }
  }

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
      note: 'API process is running. See /v1/health/ready for database readiness.',
    };
  }
}
