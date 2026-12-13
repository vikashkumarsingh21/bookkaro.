import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import pg from 'pg';
import type { Pool as PoolType, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { loadApiConfig } from '../config.js';

const { Pool } = pg;

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private pool: PoolType | null = null;

  private getPool(): PoolType {
    if (this.pool) return this.pool;
    const config = loadApiConfig();
    if (!config.databaseUrl) {
      throw new ServiceUnavailableException({
        code: 'TEMPORARILY_UNAVAILABLE',
        message: 'PostgreSQL DATABASE_URL is not configured in this environment.',
      });
    }
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30000,
    });
    return this.pool;
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.getPool().query<T>(sql, params);
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
