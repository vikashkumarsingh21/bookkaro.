import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Headers,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { TrustActionDto } from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class TrustController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Post('providers/:providerId/suspend')
  async suspendProvider(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: TrustActionDto,
  ) {
    if (!idempotencyKey?.trim() || !body?.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Idempotency-Key header and reason are required.',
      });
    }

    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'TRUST_SUSPEND_REINSTATE', { providerId });

    return this.db.withTransaction(async (client) => {
      const provRes = await client.query<{ id: string; status: string; version: number }>(
        `SELECT id, status, version FROM bookkaro.providers WHERE id = $1 FOR UPDATE`,
        [providerId],
      );
      if (provRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
      }
      const prov = provRes.rows[0]!;
      if (prov.version !== body.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale version: expected ${body.expectedVersion}, current ${prov.version}.`,
        });
      }

      const nextVersion = prov.version + 1;
      // Suspension stops new listings/requests while preserving existing confirmed bookings & allocations
      await client.query(
        `UPDATE bookkaro.providers
         SET status = 'SUSPENDED', version = $2, updated_at = now()
         WHERE id = $1`,
        [providerId, nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.provider_trust_actions (
           provider_id, action, actor_id, actor_role, reason
         ) VALUES ($1, 'SUSPEND', $2, $3, $4)`,
        [providerId, principal.userId, matchedRole, body.reason.trim()],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'PROVIDER_SUSPENDED',
          targetType: 'providers',
          targetId: providerId,
          correlationId: req.correlationId ?? 'trust',
          reason: body.reason.trim(),
          redactedBefore: { status: prov.status },
          redactedAfter: { status: 'SUSPENDED' },
        },
        client,
      );

      return { providerId, status: 'SUSPENDED', version: nextVersion };
    });
  }

  @Post('providers/:providerId/reinstate')
  async reinstateProvider(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: TrustActionDto,
  ) {
    if (!idempotencyKey?.trim() || !body?.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Idempotency-Key header and reason are required.',
      });
    }

    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'TRUST_SUSPEND_REINSTATE', { providerId });

    return this.db.withTransaction(async (client) => {
      const provRes = await client.query<{ id: string; status: string; version: number }>(
        `SELECT id, status, version FROM bookkaro.providers WHERE id = $1 FOR UPDATE`,
        [providerId],
      );
      if (provRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
      }
      const prov = provRes.rows[0]!;
      if (prov.version !== body.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale version: expected ${body.expectedVersion}, current ${prov.version}.`,
        });
      }
      if (prov.status !== 'SUSPENDED') {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: 'Only SUSPENDED providers can be reinstated.',
        });
      }

      const nextVersion = prov.version + 1;
      // Reinstates to APPROVED (not PUBLISHED) so readiness/publication gates must pass explicitly
      await client.query(
        `UPDATE bookkaro.providers
         SET status = 'APPROVED', version = $2, updated_at = now()
         WHERE id = $1`,
        [providerId, nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.provider_trust_actions (
           provider_id, action, actor_id, actor_role, reason
         ) VALUES ($1, 'REINSTATE', $2, $3, $4)`,
        [providerId, principal.userId, matchedRole, body.reason.trim()],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'PROVIDER_REINSTATED',
          targetType: 'providers',
          targetId: providerId,
          correlationId: req.correlationId ?? 'trust',
          reason: body.reason.trim(),
          redactedBefore: { status: 'SUSPENDED' },
          redactedAfter: { status: 'APPROVED' },
        },
        client,
      );

      return { providerId, status: 'APPROVED', version: nextVersion };
    });
  }
}
