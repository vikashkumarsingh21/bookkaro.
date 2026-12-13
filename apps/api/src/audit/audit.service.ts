import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../db/database.service.js';

export interface AuditRecordInput {
  actorId: string | null;
  actorRole: string;
  providerId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  correlationId: string;
  redactedBefore?: Record<string, unknown> | null;
  redactedAfter?: Record<string, unknown> | null;
  reason?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  async record(input: AuditRecordInput, client?: PoolClient): Promise<void> {
    const sql = `
      INSERT INTO bookkaro.audit_events (
        actor_id, actor_role, provider_id, action, target_type, target_id,
        correlation_id, redacted_before, redacted_after, reason
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)
    `;
    const params = [
      input.actorId,
      input.actorRole,
      input.providerId ?? null,
      input.action,
      input.targetType,
      input.targetId,
      input.correlationId,
      input.redactedBefore ? JSON.stringify(input.redactedBefore) : null,
      input.redactedAfter ? JSON.stringify(input.redactedAfter) : null,
      input.reason ?? null,
    ];

    if (client) {
      await client.query(sql, params);
    } else {
      await this.db.query(sql, params);
    }
  }
}
