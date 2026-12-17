import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AuthenticatedPrincipal,
  CreatePrivacyRequestDto,
  FinalizeOffboardingDto,
  StartOffboardingDto,
} from '@bookkaro/contracts';
import type { PoolClient } from 'pg';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Injectable()
export class OffboardingPrivacyService {
  constructor(private readonly db: DatabaseService) {}

  async initiateOffboarding(
    principal: AuthenticatedPrincipal,
    providerId: string,
    dto: StartOffboardingDto,
  ) {
    authorizeOrThrow(principal, 'PROVIDER_OFFBOARD', { providerId });
    if (!dto.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'A recorded reason is required to start provider offboarding.',
      });
    }

    return this.db.withTransaction(async (client) => {
      const provRes = await client.query<{ id: string; status: string; version: number }>(
        `SELECT id, status, version FROM bookkaro.providers WHERE id = $1 FOR UPDATE`,
        [providerId],
      );
      if (provRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
      }
      const prov = provRes.rows[0]!;
      if (prov.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Expected provider version ${String(dto.expectedVersion)}, found ${String(prov.version)}.`,
        });
      }

      const obligations = await this.collectUnresolvedObligations(client, providerId);
      const offboardingRef = `OFF-${randomBytes(4).toString('hex').toUpperCase()}`;

      // Block new activity via existing provider status without cancelling confirmed bookings
      await client.query(
        `UPDATE bookkaro.providers
         SET status = 'SUSPENDED', version = version + 1, updated_at = now()
         WHERE id = $1`,
        [providerId],
      );

      const ins = await client.query(
        `INSERT INTO bookkaro.provider_offboarding_cases (
           offboarding_ref, provider_id, status, initiated_by, reason, obligations_snapshot
         ) VALUES ($1, $2, 'INITIATED', $3, $4, $5::jsonb)
         RETURNING id, offboarding_ref, status, obligations_snapshot, version`,
        [offboardingRef, providerId, principal.userId, dto.reason.trim(), JSON.stringify(obligations)],
      );

      return ins.rows[0];
    });
  }

  async finalizeOffboarding(
    principal: AuthenticatedPrincipal,
    offboardingId: string,
    dto: FinalizeOffboardingDto,
  ) {
    authorizeOrThrow(principal, 'PROVIDER_OFFBOARD');

    return this.db.withTransaction(async (client) => {
      const caseRes = await client.query<{
        id: string;
        provider_id: string;
        status: string;
        version: number;
      }>(
        `SELECT id, provider_id, status, version
         FROM bookkaro.provider_offboarding_cases
         WHERE id = $1
         FOR UPDATE`,
        [offboardingId],
      );
      if (caseRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Offboarding case not found.' });
      }
      const offCase = caseRes.rows[0]!;
      if (offCase.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Expected offboarding version ${String(dto.expectedVersion)}, found ${String(offCase.version)}.`,
        });
      }

      // Lock provider and recheck unresolved obligations at finalization
      await client.query(`SELECT id FROM bookkaro.providers WHERE id = $1 FOR UPDATE`, [
        offCase.provider_id,
      ]);
      const currentObligations = await this.collectUnresolvedObligations(
        client,
        offCase.provider_id,
      );

      const hasUnresolved =
        currentObligations.activeBookings > 0 ||
        currentObligations.openTickets > 0 ||
        currentObligations.openExceptions > 0 ||
        currentObligations.openDisputes > 0;

      if (hasUnresolved && !dto.retainedObligationAuthority?.trim()) {
        throw new ConflictException({
          code: 'UNRESOLVED_OBLIGATIONS_BLOCK_CLOSURE',
          message:
            'Unresolved bookings, tickets, exceptions, or disputes remain. Resolve via owning workflows or supply retainedObligationAuthority.',
          obligations: currentObligations,
        });
      }

      // Close only this provider; never delete shared user accounts or other memberships
      const upd = await client.query(
        `UPDATE bookkaro.provider_offboarding_cases
         SET status = 'FINALIZED',
             obligations_snapshot = $2::jsonb,
             retained_obligation_authority = $3,
             finalized_by = $4,
             finalized_at = now(),
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING id, offboarding_ref, status, finalized_at, version`,
        [
          offCase.id,
          JSON.stringify(currentObligations),
          dto.retainedObligationAuthority?.trim() ?? null,
          principal.userId,
        ],
      );
      return upd.rows[0];
    });
  }

  private async collectUnresolvedObligations(client: PoolClient, providerId: string) {
    const res = await client.query<{
      active_bookings: string;
      open_tickets: string;
      open_exceptions: string;
      open_disputes: string;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM bookkaro.bookings WHERE provider_id = $1 AND state IN ('REQUESTED', 'CONFIRMED')) AS active_bookings,
         (SELECT COUNT(*) FROM bookkaro.support_tickets WHERE provider_id = $1 AND status IN ('OPEN', 'IN_REVIEW')) AS open_tickets,
         (SELECT COUNT(*) FROM bookkaro.billing_exceptions WHERE provider_id = $1 AND status = 'OPEN') AS open_exceptions,
         (SELECT COUNT(*) FROM bookkaro.billing_disputes WHERE provider_id = $1 AND status IN ('OPEN', 'UNDER_REVIEW')) AS open_disputes`,
      [providerId],
    );
    const row = res.rows[0];
    return {
      activeBookings: Number(row?.active_bookings ?? 0),
      openTickets: Number(row?.open_tickets ?? 0),
      openExceptions: Number(row?.open_exceptions ?? 0),
      openDisputes: Number(row?.open_disputes ?? 0),
    };
  }

  /**
   * FR-005: Enforces plan staff limits under concurrent invitation attempts.
   */
  async assertStaffEntitlementAvailable(
    client: PoolClient,
    providerId: string,
    maxStaffLimit: number | null,
  ) {
    if (maxStaffLimit === null) return;
    await client.query(`SELECT id FROM bookkaro.providers WHERE id = $1 FOR UPDATE`, [providerId]);
    const countRes = await client.query<{ total: string }>(
      `SELECT (
         (SELECT COUNT(*) FROM bookkaro.provider_memberships WHERE provider_id = $1 AND status = 'ACTIVE') +
         (SELECT COUNT(*) FROM bookkaro.staff_invitations WHERE provider_id = $1 AND status = 'PENDING' AND expires_at > now())
       ) AS total`,
      [providerId],
    );
    const total = Number(countRes.rows[0]?.total ?? 0);
    if (total >= maxStaffLimit) {
      throw new ConflictException({
        code: 'PLAN_STAFF_LIMIT_REACHED',
        message: `Active staff and pending invitations (${String(total)}) reached plan limit (${String(maxStaffLimit)}).`,
      });
    }
  }

  async submitPrivacyRequest(principal: AuthenticatedPrincipal, dto: CreatePrivacyRequestDto) {
    authorizeOrThrow(principal, 'PROFILE_READ_OWN', { targetUserId: principal.userId });
    const reqRef = `PRVREQ-${randomBytes(4).toString('hex').toUpperCase()}`;
    const res = await this.db.query(
      `INSERT INTO bookkaro.privacy_requests (
         request_ref, user_id, request_type, status, retention_notes
       ) VALUES ($1, $2, $3, 'SUBMITTED', $4)
       RETURNING id, request_ref, request_type, status, created_at`,
      [reqRef, principal.userId, dto.requestType, dto.notes?.trim() ?? null],
    );
    return res.rows[0];
  }

  async listSavedProviders(principal: AuthenticatedPrincipal) {
    authorizeOrThrow(principal, 'PROFILE_READ_OWN', { targetUserId: principal.userId });
    const res = await this.db.query(
      `SELECT csp.provider_id, csp.created_at,
              p.legal_name, p.trade_name, p.status,
              (p.status = 'PUBLISHED') AS bookable
       FROM bookkaro.customer_saved_providers csp
       JOIN bookkaro.providers p ON p.id = csp.provider_id
       WHERE csp.customer_id = $1
       ORDER BY csp.created_at DESC`,
      [principal.userId],
    );
    return { savedProviders: res.rows };
  }

  async toggleSavedProvider(
    principal: AuthenticatedPrincipal,
    providerId: string,
    save: boolean,
  ) {
    authorizeOrThrow(principal, 'PROFILE_READ_OWN', { targetUserId: principal.userId });
    if (save) {
      await this.db.query(
        `INSERT INTO bookkaro.customer_saved_providers (customer_id, provider_id)
         VALUES ($1, $2)
         ON CONFLICT (customer_id, provider_id) DO NOTHING`,
        [principal.userId, providerId],
      );
    } else {
      await this.db.query(
        `DELETE FROM bookkaro.customer_saved_providers
         WHERE customer_id = $1 AND provider_id = $2`,
        [principal.userId, providerId],
      );
    }
    return { providerId, saved: save };
  }
}
