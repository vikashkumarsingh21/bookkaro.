import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ApproveAmendmentDto,
  AuthenticatedPrincipal,
  CancelBookingDto,
  CompleteBookingDto,
  CustomerBillDecisionDto,
  FulfilmentEventKind,
  LaunchCategory,
  NoShowBookingDto,
  ProposeAmendmentDto,
  RecordFulfilmentDto,
  SubmitFinalBillDto,
} from '@bookkaro/contracts';
import { eligibleUnits } from './candidates.js';
import { quoteSelection } from './review.js';
import type { CategoryBookingRequest } from '@bookkaro/contracts';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { enumerateStayDates } from '../catalogue/catalogue-validators.js';
import { DatabaseService } from '../db/database.service.js';
import { hashCanonicalPayload } from './idempotency.js';
import {
  computeHotelNetDeltaPlan,
  validateCompletionEligibility,
  validateFulfilmentEventOrder,
  validateNoShowEligibility,
} from './lifecycle-validators.js';

@Injectable()
export class LifecycleService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async acquireBranchLock(client: PoolClient, branchId: string): Promise<void> {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [branchId]);
  }

  private async checkIdempotency(
    client: PoolClient,
    principalId: string,
    operation: string,
    idempotencyKey: string,
    payloadHash: string,
  ): Promise<{ replay: unknown | null }> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [
      JSON.stringify([principalId, operation, idempotencyKey]),
    ]);
    const existing = await client.query<{
      payload_hash: string;
      status: string;
      response_snapshot: unknown;
    }>(
      `SELECT payload_hash, status, response_snapshot
       FROM bookkaro.idempotency_records
       WHERE principal_id = $1 AND operation = $2 AND idempotency_key = $3
       FOR UPDATE`,
      [principalId, operation, idempotencyKey],
    );
    if (existing.rows.length > 0) {
      const row = existing.rows[0]!;
      if (row.payload_hash !== payloadHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'Idempotency-Key was already used with a different payload.',
        });
      }
      if (row.status === 'COMPLETED' && row.response_snapshot) {
        return { replay: row.response_snapshot };
      }
      throw new ConflictException({
        code: 'STATE_CONFLICT',
        message: 'Matching command is already in progress.',
      });
    }
    await client.query(
      `INSERT INTO bookkaro.idempotency_records (
         principal_id, operation, idempotency_key, payload_hash, status
       ) VALUES ($1, $2, $3, $4, 'IN_PROGRESS')`,
      [principalId, operation, idempotencyKey, payloadHash],
    );
    return { replay: null };
  }

  private async finishIdempotency(
    client: PoolClient,
    principalId: string,
    operation: string,
    idempotencyKey: string,
    resourceId: string,
    statusCode: number,
    snapshot: unknown,
  ): Promise<void> {
    await client.query(
      `UPDATE bookkaro.idempotency_records
       SET status = 'COMPLETED', resource_id = $4, response_code = $5, response_snapshot = $6::jsonb
       WHERE principal_id = $1 AND operation = $2 AND idempotency_key = $3`,
      [principalId, operation, idempotencyKey, resourceId, statusCode, JSON.stringify(snapshot)],
    );
  }

  async cancelBooking(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: CancelBookingDto,
  ) {
    if (!dto?.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'A cancellation reason is required.',
      });
    }

    const operation = `CANCEL_BOOKING:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        booking_ref: string;
        customer_id: string;
        provider_id: string;
        branch_id: string;
        category_code: LaunchCategory;
        state: string;
        starts_at: Date;
        version: number;
        cancelled_at: Date | null;
        cancellation_reason: string | null;
      }>(
        `SELECT id, booking_ref, customer_id, provider_id, branch_id, category_code, state,
                starts_at, version, cancelled_at, cancellation_reason
         FROM bookkaro.bookings
         WHERE id = $1
         FOR UPDATE`,
        [bookingId],
      );

      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      const isCustomer = booking.customer_id === principal.userId;
      const actorRole = isCustomer
        ? 'CUSTOMER'
        : authorizeOrThrow(principal, 'BOOKING_DECIDE', {
            providerId: booking.provider_id,
            branchId: booking.branch_id,
          });

      if (replay) {
        return replay;
      }

      // Explicit SRS terminal-idempotency exception: already-CANCELLED returns existing result
      if (booking.state === 'CANCELLED') {
        const existingResult = {
          id: booking.id,
          bookingRef: booking.booking_ref,
          state: 'CANCELLED',
          version: booking.version,
          cancelledAt: booking.cancelled_at,
          reason: booking.cancellation_reason,
          alreadyCancelled: true,
        };
        await this.finishIdempotency(
          client,
          principal.userId,
          operation,
          idempotencyKey,
          booking.id,
          200,
          existingResult,
        );
        return existingResult;
      }

      if (booking.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale version: expected ${dto.expectedVersion}, current ${booking.version}.`,
        });
      }

      if (booking.state !== 'REQUESTED' && booking.state !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'INVALID_TRANSITION',
          message: `Booking in state ${booking.state} cannot be cancelled.`,
        });
      }

      await this.acquireBranchLock(client, booking.branch_id);

      const nowRes = await client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`);
      const dbNow = new Date(nowRes.rows[0]!.now);

      if (booking.state === 'CONFIRMED') {
        // In-progress hotel stays cannot be blanket-cancelled without explicit departure/exception workflow
        if (
          booking.category_code === 'HOTEL_STAY' &&
          dbNow.getTime() >= booking.starts_at.getTime()
        ) {
          const arrivalRes = await client.query(
            `SELECT 1 FROM bookkaro.booking_fulfilment_events
             WHERE booking_id = $1 AND event_kind = 'HOTEL_ARRIVAL'`,
            [booking.id],
          );
          if (arrivalRes.rows.length > 0) {
            throw new ConflictException({
              code: 'POLICY_DISALLOWS_ACTION',
              message:
                'In-progress hotel stay requires early-departure fulfilment review rather than blanket cancellation.',
            });
          }
        }

        // Release current active allocations once
        if (booking.category_code === 'HOTEL_STAY') {
          const allocs = await client.query<{
            room_type_id: string;
            stay_date: string;
            units: number;
          }>(
            `SELECT room_type_id, to_char(stay_date, 'YYYY-MM-DD') AS stay_date, units
             FROM bookkaro.hotel_nightly_allocations
             WHERE booking_id = $1 AND released_at IS NULL
             ORDER BY stay_date ASC
             FOR UPDATE`,
            [booking.id],
          );

          if (allocs.rows.length > 0) {
            const dates = allocs.rows.map((a) => a.stay_date);
            await client.query(
              `SELECT 1 FROM bookkaro.hotel_nightly_inventory
               WHERE room_type_id = $1 AND stay_date = ANY($2::date[])
               ORDER BY stay_date ASC
               FOR UPDATE`,
              [allocs.rows[0]!.room_type_id, dates],
            );
            for (const a of allocs.rows) {
              await client.query(
                `UPDATE bookkaro.hotel_nightly_inventory
                 SET allocated_units = allocated_units - $3, version = version + 1, updated_at = now()
                 WHERE room_type_id = $1 AND stay_date = $2::date`,
                [a.room_type_id, a.stay_date, a.units],
              );
            }
            await client.query(
              `UPDATE bookkaro.hotel_nightly_allocations
               SET released_at = now()
               WHERE booking_id = $1 AND released_at IS NULL`,
              [booking.id],
            );
          }
        } else {
          await client.query(
            `UPDATE bookkaro.resource_reservations
             SET released_at = now(), reason = $2, version = version + 1
             WHERE booking_id = $1 AND released_at IS NULL`,
            [booking.id, `Booking cancelled: ${dto.reason.trim()}`],
          );
        }
      }

      const nextVersion = booking.version + 1;
      await client.query(
        `UPDATE bookkaro.bookings
         SET state = 'CANCELLED', cancelled_at = now(), cancelled_by = $2,
             cancellation_reason = $3, version = $4, updated_at = now()
         WHERE id = $1`,
        [booking.id, principal.userId, dto.reason.trim(), nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.booking_events (
           booking_id, provider_id, branch_id, aggregate_version, event_type,
           actor_id, actor_role, previous_state, new_state, reason
         ) VALUES ($1, $2, $3, $4, 'BOOKING_CANCELLED', $5, $6, $7, 'CANCELLED', $8)`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          nextVersion,
          principal.userId,
          actorRole,
          booking.state,
          dto.reason.trim(),
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingCancelled', $3::jsonb)`,
        [
          booking.id,
          nextVersion,
          JSON.stringify({
            bookingId: booking.id,
            bookingRef: booking.booking_ref,
            previousState: booking.state,
            reason: dto.reason.trim(),
          }),
        ],
      );

      const result = {
        id: booking.id,
        bookingRef: booking.booking_ref,
        state: 'CANCELLED',
        version: nextVersion,
        cancelledAt: dbNow.toISOString(),
        reason: dto.reason.trim(),
        alreadyCancelled: false,
      };

      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        booking.id,
        200,
        result,
      );

      return result;
    });
  }

  async proposeAmendment(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: ProposeAmendmentDto,
  ) {
    const operation = `PROPOSE_AMENDMENT:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        customer_id: string;
        provider_id: string;
        branch_id: string;
        category_code: LaunchCategory;
        state: string;
        version: number;
        timezone_snapshot: string;
        selection_json: Record<string, unknown>;
        price_snapshot: Record<string, unknown>;
        policy_snapshot: Record<string, unknown>;
      }>(
        `SELECT id, customer_id, provider_id, branch_id, category_code, state, version,
                timezone_snapshot, selection_json, price_snapshot, policy_snapshot
         FROM bookkaro.bookings WHERE id = $1`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      const isCustomer = booking.customer_id === principal.userId;
      if (!isCustomer) {
        authorizeOrThrow(principal, 'BOOKING_DECIDE', {
          providerId: booking.provider_id,
          branchId: booking.branch_id,
        });
      }
      if (replay) return replay;

      if (booking.state !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'INVALID_TRANSITION',
          message: 'Only CONFIRMED bookings can receive reschedule/amendment proposals.',
        });
      }
      if (booking.version !== dto.baseBookingVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Base booking version mismatch: expected ${dto.baseBookingVersion}, current ${booking.version}.`,
        });
      }
      if (dto.proposedSelection.category !== booking.category_code) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Cross-category amendments are not permitted.',
        });
      }

      const proposed = await quoteSelection(
        client,
        booking.provider_id,
        booking.branch_id,
        dto.proposedSelection,
        booking.timezone_snapshot,
      );
      const revisedPrice = {
        currency: 'INR',
        amountMinor: proposed.totalMinor,
        offer: proposed.offer,
        start: proposed.startsAt.toISOString(),
        end: proposed.endsAt.toISOString(),
      };
      const revisedPolicy = {
        id: proposed.offer.policy_version_id,
        terms_json: proposed.offer.terms,
      };
      const quoteHash = hashCanonicalPayload({
        bookingId: booking.id,
        baseBookingVersion: booking.version,
        proposedSelection: dto.proposedSelection,
        revisedPrice,
        revisedPolicy,
      });

      const ins = await client.query<{ id: string; expires_at: Date }>(
        `INSERT INTO bookkaro.booking_amendments (
           booking_id, provider_id, branch_id, category_code, amendment_version,
           base_booking_version, current_selection_json, proposed_selection_json,
           revised_price_snapshot, revised_policy_snapshot, quote_hash, expires_at,
           proposed_by,
           customer_approved_by, customer_approved_at,
           provider_approved_by, provider_approved_at,
           status, reason
         ) VALUES (
           $1, $2, $3, $4, 1, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10,
           now() + interval '24 hours', $11,
           $12, CASE WHEN $12::uuid IS NOT NULL THEN now() ELSE NULL END,
           $13, CASE WHEN $13::uuid IS NOT NULL THEN now() ELSE NULL END,
           'PENDING_APPROVAL', $14
         )
         RETURNING id, expires_at`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          booking.category_code,
          booking.version,
          JSON.stringify(booking.selection_json),
          JSON.stringify(dto.proposedSelection),
          JSON.stringify(revisedPrice),
          JSON.stringify(revisedPolicy),
          quoteHash,
          principal.userId,
          isCustomer ? principal.userId : null,
          isCustomer ? null : principal.userId,
          dto.reason?.trim() ?? null,
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'AMENDMENT', 1, 'AmendmentProposed', $2::jsonb)`,
        [
          ins.rows[0]!.id,
          JSON.stringify({
            amendmentId: ins.rows[0]!.id,
            bookingId: booking.id,
            quoteHash,
          }),
        ],
      );

      const res = {
        amendmentId: ins.rows[0]!.id,
        bookingId: booking.id,
        baseBookingVersion: booking.version,
        quoteHash,
        status: 'PENDING_APPROVAL',
        expiresAt: ins.rows[0]!.expires_at,
      };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        ins.rows[0]!.id,
        201,
        res,
      );
      return res;
    });
  }

  async approveAmendment(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    amendmentId: string,
    idempotencyKey: string,
    dto: ApproveAmendmentDto,
  ) {
    const operation = `APPROVE_AMENDMENT:${amendmentId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const amRes = await client.query<{
        id: string;
        booking_id: string;
        provider_id: string;
        branch_id: string;
        amendment_version: number;
        quote_hash: string;
        expires_at: Date;
        status: string;
        customer_approved_by: string | null;
        provider_approved_by: string | null;
        customer_id: string;
      }>(
        `SELECT a.id, a.booking_id, a.provider_id, a.branch_id, a.amendment_version,
                a.quote_hash, a.expires_at, a.status, a.customer_approved_by,
                a.provider_approved_by, b.customer_id
         FROM bookkaro.booking_amendments a
         JOIN bookkaro.bookings b ON b.id = a.booking_id
         WHERE a.id = $1 AND a.booking_id = $2
         FOR UPDATE`,
        [amendmentId, bookingId],
      );
      if (amRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Amendment not found.' });
      }
      const am = amRes.rows[0]!;

      const isCustomer = am.customer_id === principal.userId;
      if (!isCustomer) {
        authorizeOrThrow(principal, 'BOOKING_DECIDE', {
          providerId: am.provider_id,
          branchId: am.branch_id,
        });
      }
      if (replay) return replay;

      if (am.amendment_version !== dto.expectedAmendmentVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Amendment version mismatch.',
        });
      }
      if (am.quote_hash !== dto.quoteHash) {
        throw new ConflictException({
          code: 'QUOTE_CHANGED_OR_EXPIRED',
          message: 'Approval quoteHash does not match current amendment quote.',
        });
      }
      if (am.status !== 'PENDING_APPROVAL' || new Date(am.expires_at).getTime() <= Date.now()) {
        throw new ConflictException({
          code: 'QUOTE_CHANGED_OR_EXPIRED',
          message: 'Amendment is expired or no longer pending approval.',
        });
      }

      const custBy = isCustomer ? principal.userId : am.customer_approved_by;
      const provBy = !isCustomer ? principal.userId : am.provider_approved_by;
      const nextStatus = custBy && provBy ? 'READY_TO_APPLY' : 'PENDING_APPROVAL';
      const nextVer = am.amendment_version + 1;

      await client.query(
        `UPDATE bookkaro.booking_amendments
         SET customer_approved_by = $2,
             customer_approved_at = CASE WHEN $2::uuid IS NOT NULL AND customer_approved_at IS NULL THEN now() ELSE customer_approved_at END,
             provider_approved_by = $3,
             provider_approved_at = CASE WHEN $3::uuid IS NOT NULL AND provider_approved_at IS NULL THEN now() ELSE provider_approved_at END,
             status = $4,
             amendment_version = $5,
             updated_at = now()
         WHERE id = $1`,
        [am.id, custBy, provBy, nextStatus, nextVer],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'AMENDMENT', $2, 'AmendmentApprovalRecorded', $3::jsonb)`,
        [am.id, nextVer, JSON.stringify({ amendmentId: am.id, bookingId, status: nextStatus })],
      );

      const res = { amendmentId: am.id, status: nextStatus, amendmentVersion: nextVer };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        am.id,
        200,
        res,
      );
      return res;
    });
  }

  async applyAmendment(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    expectedVersion: number,
    amendmentId: string,
  ) {
    const operation = `RESCHEDULE_BOOKING:${bookingId}`;
    const payloadHash = hashCanonicalPayload({ expectedVersion, amendmentId });

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        timezone_snapshot: string;
        booking_ref: string;
        provider_id: string;
        branch_id: string;
        category_code: LaunchCategory;
        state: string;
        version: number;
      }>(
        `SELECT id, booking_ref, provider_id, branch_id, category_code, state, version, timezone_snapshot
         FROM bookkaro.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      const matchedRole = authorizeOrThrow(principal, 'BOOKING_DECIDE', {
        providerId: booking.provider_id,
        branchId: booking.branch_id,
      });

      if (replay) return replay;

      await this.acquireBranchLock(client, booking.branch_id);

      const amRes = await client.query<{
        id: string;
        base_booking_version: number;
        status: string;
        expires_at: Date;
        customer_approved_by: string | null;
        provider_approved_by: string | null;
        proposed_selection_json: Record<string, unknown>;
        revised_price_snapshot: Record<string, unknown>;
      }>(
        `SELECT id, base_booking_version, status, expires_at, customer_approved_by,
                provider_approved_by, proposed_selection_json, revised_price_snapshot
         FROM bookkaro.booking_amendments
         WHERE id = $1 AND booking_id = $2
         FOR UPDATE`,
        [amendmentId, booking.id],
      );
      if (amRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Amendment not found.' });
      }
      const am = amRes.rows[0]!;

      const nowRes = await client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`);
      const dbNowMs = new Date(nowRes.rows[0]!.now).getTime();

      if (booking.version !== expectedVersion || am.base_booking_version !== booking.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Booking version changed since amendment was proposed.',
        });
      }
      if (booking.state !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'INVALID_TRANSITION',
          message: 'Only CONFIRMED bookings can be rescheduled.',
        });
      }
      if (am.status !== 'READY_TO_APPLY' || !am.customer_approved_by || !am.provider_approved_by) {
        throw new ConflictException({
          code: 'MISSING_APPROVAL',
          message: 'Amendment requires both customer and provider approvals before application.',
        });
      }
      if (dbNowMs > new Date(am.expires_at).getTime()) {
        throw new ConflictException({
          code: 'QUOTE_CHANGED_OR_EXPIRED',
          message: 'Amendment proposal expired before application.',
        });
      }

      const replacement = await quoteSelection(
        client,
        booking.provider_id,
        booking.branch_id,
        am.proposed_selection_json as unknown as CategoryBookingRequest,
        booking.timezone_snapshot,
      );
      const approved = {
        currency: 'INR',
        amountMinor: replacement.totalMinor,
        offer: replacement.offer,
        start: replacement.startsAt.toISOString(),
        end: replacement.endsAt.toISOString(),
      };
      if (
        replacement.startsAt.getTime() <= dbNowMs ||
        hashCanonicalPayload(approved) !== hashCanonicalPayload(am.revised_price_snapshot)
      )
        throw new ConflictException({
          code: 'QUOTE_CHANGED_OR_EXPIRED',
          message: 'Replacement terms changed. Review a new proposal.',
        });
      if (booking.category_code === 'HOTEL_STAY') {
        const sel = am.proposed_selection_json as {
          roomTypeId: string;
          checkInDate: string;
          checkOutDate: string;
          roomCount: number;
        };
        const newDates = enumerateStayDates(sel.checkInDate, sel.checkOutDate);

        const oldAllocs = await client.query<{
          room_type_id: string;
          stay_date: string;
          units: number;
        }>(
          `SELECT room_type_id, to_char(stay_date, 'YYYY-MM-DD') AS stay_date, units
           FROM bookkaro.hotel_nightly_allocations
           WHERE booking_id = $1 AND released_at IS NULL`,
          [booking.id],
        );

        const oldMap = new Map(
          oldAllocs.rows.map((r) => [`${r.room_type_id}:${r.stay_date}`, r.units]),
        );
        const newMap = new Map(newDates.map((d) => [`${sel.roomTypeId}:${d}`, sel.roomCount]));
        const unionKeys = Array.from(new Set([...oldMap.keys(), ...newMap.keys()])).sort();

        // Lock union of buckets in canonical order
        const buckets = [];
        for (const key of unionKeys) {
          const [rtId, stayDate] = key.split(':') as [string, string];
          const invRes = await client.query<{ total_units: number; allocated_units: number }>(
            `SELECT total_units, allocated_units
             FROM bookkaro.hotel_nightly_inventory
             WHERE room_type_id = $1 AND stay_date = $2::date AND provider_id = $3
             FOR UPDATE`,
            [rtId, stayDate, booking.provider_id],
          );
          if (invRes.rows.length === 0) {
            throw new ConflictException({
              code: 'INVENTORY_CONFLICT',
              message: `Missing hotel stock bucket for ${stayDate}.`,
            });
          }
          buckets.push({
            roomTypeId: rtId,
            stayDate,
            totalUnits: invRes.rows[0]!.total_units,
            currentTotalAllocated: invRes.rows[0]!.allocated_units,
            thisBookingCurrentUnits: oldMap.get(key) ?? 0,
            replacementUnits: newMap.get(key) ?? 0,
          });
        }

        let deltas;
        try {
          deltas = computeHotelNetDeltaPlan(buckets);
        } catch (err) {
          throw new ConflictException({
            code: 'INVENTORY_CONFLICT',
            message: err instanceof Error ? err.message : 'Insufficient replacement stock.',
          });
        }

        for (const d of deltas) {
          if (d.delta !== 0) {
            await client.query(
              `UPDATE bookkaro.hotel_nightly_inventory
               SET allocated_units = $3, version = version + 1, updated_at = now()
               WHERE room_type_id = $1 AND stay_date = $2::date`,
              [d.roomTypeId, d.stayDate, d.nextAllocated],
            );
          }
        }

        await client.query(
          `UPDATE bookkaro.hotel_nightly_allocations
           SET released_at = now()
           WHERE booking_id = $1 AND released_at IS NULL`,
          [booking.id],
        );

        for (const stayDate of newDates) {
          await client.query(
            `INSERT INTO bookkaro.hotel_nightly_allocations (
               provider_id, branch_id, room_type_id, stay_date, booking_id, units
             ) VALUES ($1, $2, $3, $4::date, $5, $6)`,
            [
              booking.provider_id,
              booking.branch_id,
              sel.roomTypeId,
              stayDate,
              booking.id,
              sel.roomCount,
            ],
          );
        }
      } else {
        // Restaurant or Salon: atomically UPDATE existing active resource_reservations row
        const candidates = await eligibleUnits(
          client,
          booking.category_code,
          booking.branch_id,
          am.proposed_selection_json,
          new Date(replacement.startsAt.getTime() - replacement.bufferBefore * 60000),
          new Date(replacement.endsAt.getTime() + replacement.bufferAfter * 60000),
        );
        let updated = false;
        for (const candidate of candidates.rows) {
          await client.query('SAVEPOINT replace_interval');
          try {
            const result = await client.query(
              `UPDATE bookkaro.resource_reservations SET capacity_unit_id=$2,
              occupied_range=tstzrange($3::timestamptz,$4::timestamptz,'[)'),version=version+1
              WHERE booking_id=$1 AND released_at IS NULL`,
              [
                booking.id,
                candidate.id,
                new Date(replacement.startsAt.getTime() - replacement.bufferBefore * 60000),
                new Date(replacement.endsAt.getTime() + replacement.bufferAfter * 60000),
              ],
            );
            await client.query('RELEASE SAVEPOINT replace_interval');
            updated = result.rowCount === 1;
            break;
          } catch (error) {
            await client.query('ROLLBACK TO SAVEPOINT replace_interval');
            if ((error as { code?: string }).code !== '23P01') throw error;
          }
        }
        if (!updated)
          throw new ConflictException({
            code: 'INVENTORY_CONFLICT',
            message: 'Replacement capacity unavailable.',
          });
      }

      const nextVersion = booking.version + 1;
      await client.query(
        `UPDATE bookkaro.bookings
         SET selection_json = $2::jsonb,
             price_snapshot = $3::jsonb,
             current_amendment_id = $4,
             version = $5, starts_at=$6, ends_at=$7, policy_snapshot=$8, category_snapshot=$9,
             updated_at = now()
         WHERE id = $1`,
        [
          booking.id,
          JSON.stringify({
            ...am.proposed_selection_json,
            bufferBefore: replacement.bufferBefore,
            bufferAfter: replacement.bufferAfter,
          }),
          JSON.stringify({ currency: 'INR', amountMinor: replacement.totalMinor }),
          am.id,
          nextVersion,
          replacement.startsAt,
          replacement.endsAt,
          JSON.stringify({
            id: replacement.offer.policy_version_id,
            terms_json: replacement.offer.terms,
          }),
          JSON.stringify({
            categoryFormVersion: replacement.offer.form_version,
            ratePlanVersionId: replacement.offer.rate_id,
            details: replacement.offer.details,
          }),
        ],
      );

      if (booking.category_code === 'HOTEL_STAY') {
        const nextSel = am.proposed_selection_json as {
          roomTypeId: string;
          roomCount: number;
          adults: number;
          children?: number;
          checkInDate: string;
          checkOutDate: string;
        };
        await client.query(
          `UPDATE bookkaro.hotel_stay_details
           SET room_type_id = $2, room_count = $3, adults = $4, children = $5,
               check_in_date = $6::date, check_out_date = $7::date, updated_at = now()
           WHERE booking_id = $1`,
          [
            booking.id,
            nextSel.roomTypeId,
            nextSel.roomCount,
            nextSel.adults,
            nextSel.children ?? 0,
            nextSel.checkInDate,
            nextSel.checkOutDate,
          ],
        );
      } else if (booking.category_code === 'RESTAURANT_TABLE') {
        const nextSel = am.proposed_selection_json as {
          sessionRuleId: string;
          partySize: number;
          seatingPreference?: string;
        };
        await client.query(
          `UPDATE bookkaro.restaurant_booking_details
           SET session_rule_id = $2, party_size = $3, seating_preference = $4, updated_at = now()
           WHERE booking_id = $1`,
          [
            booking.id,
            nextSel.sessionRuleId,
            nextSel.partySize,
            nextSel.seatingPreference ?? null,
          ],
        );
      }

      await client.query(
        `UPDATE bookkaro.booking_amendments
         SET status = 'APPLIED', applied_booking_version = $2, updated_at = now()
         WHERE id = $1`,
        [am.id, nextVersion],
      );

      // Booking remains CONFIRMED; record RESCHEDULED history event
      await client.query(
        `INSERT INTO bookkaro.booking_events (
           booking_id, provider_id, branch_id, aggregate_version, event_type,
           actor_id, actor_role, previous_state, new_state, safe_payload
         ) VALUES ($1, $2, $3, $4, 'RESCHEDULED', $5, $6, 'CONFIRMED', 'CONFIRMED', $7::jsonb)`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          nextVersion,
          principal.userId,
          matchedRole,
          JSON.stringify({ amendmentId: am.id }),
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingRescheduled', $3::jsonb)`,
        [
          booking.id,
          nextVersion,
          JSON.stringify({ bookingId: booking.id, amendmentId: am.id, version: nextVersion }),
        ],
      );

      const res = {
        id: booking.id,
        bookingRef: booking.booking_ref,
        state: 'CONFIRMED',
        version: nextVersion,
        appliedAmendmentId: am.id,
      };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        booking.id,
        200,
        res,
      );
      return res;
    });
  }

  async recordFulfilmentEvent(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: RecordFulfilmentDto,
  ) {
    const operation = `FULFILMENT:${bookingId}:${dto.eventKind}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        provider_id: string;
        branch_id: string;
        category_code: LaunchCategory;
        state: string;
        version: number;
      }>(
        `SELECT id, provider_id, branch_id, category_code, state, version
         FROM bookkaro.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      authorizeOrThrow(principal, 'BOOKING_DECIDE', {
        providerId: booking.provider_id,
        branchId: booking.branch_id,
      });

      if (replay) return replay;
      if (booking.state !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'INVALID_TRANSITION',
          message: 'Fulfilment events require CONFIRMED state.',
        });
      }

      const nowRes = await client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`);
      const dbNowMs = new Date(nowRes.rows[0]!.now).getTime();
      const eventTimeMs = new Date(dto.eventTimeIso).getTime();

      const existingRes = await client.query<{ event_kind: FulfilmentEventKind }>(
        `SELECT event_kind FROM bookkaro.booking_fulfilment_events WHERE booking_id = $1`,
        [booking.id],
      );

      try {
        validateFulfilmentEventOrder({
          category: booking.category_code,
          existingKinds: existingRes.rows.map((r) => r.event_kind),
          nextKind: dto.eventKind,
          eventTimeMs,
          dbNowMs,
        });
      } catch (err) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: err instanceof Error ? err.message : 'Invalid fulfilment event.',
        });
      }

      const ins = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.booking_fulfilment_events (
           booking_id, provider_id, branch_id, category_code, event_kind,
           event_time, actor_id, evidence_document_id, notes
         ) VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7, $8, $9)
         RETURNING id`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          booking.category_code,
          dto.eventKind,
          dto.eventTimeIso,
          principal.userId,
          dto.evidenceDocumentId ?? null,
          dto.notes?.trim() ?? '',
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingFulfilmentRecorded', $3::jsonb)`,
        [
          booking.id,
          booking.version,
          JSON.stringify({
            bookingId: booking.id,
            fulfilmentEventId: ins.rows[0]!.id,
            eventKind: dto.eventKind,
          }),
        ],
      );

      const res = { fulfilmentEventId: ins.rows[0]!.id, eventKind: dto.eventKind };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        ins.rows[0]!.id,
        201,
        res,
      );
      return res;
    });
  }

  async submitFinalBill(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: SubmitFinalBillDto,
  ) {
    const operation = `SUBMIT_BILL:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        provider_id: string;
        branch_id: string;
        state: string;
        version: number;
        price_snapshot: { amountMinor?: number };
      }>(
        `SELECT id, provider_id, branch_id, state, version, price_snapshot
         FROM bookkaro.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      authorizeOrThrow(principal, 'BOOKING_DECIDE', {
        providerId: booking.provider_id,
        branchId: booking.branch_id,
      });

      if (replay) return replay;

      if (booking.version !== dto.expectedVersion || booking.state !== 'CONFIRMED')
        throw new ConflictException('Booking changed or is no longer confirmed.');
      if (!Number.isSafeInteger(dto.finalAmountMinor) || dto.finalAmountMinor < 0)
        throw new BadRequestException('Invalid final amount.');
      const origMinor = booking.price_snapshot?.amountMinor ?? 0;
      const ins = await client.query<{ id: string; version: number }>(
        `INSERT INTO bookkaro.booking_final_bills (
           booking_id, provider_id, branch_id, original_estimate_minor, final_amount_minor,
           line_items, adjustment_reason, provider_reported_paid_minor
         ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
         ON CONFLICT (booking_id) DO UPDATE
         SET final_amount_minor = EXCLUDED.final_amount_minor,
             line_items = EXCLUDED.line_items,
             adjustment_reason = EXCLUDED.adjustment_reason,
             provider_reported_paid_minor = EXCLUDED.provider_reported_paid_minor,
             customer_bill_approved_at = NULL,
             bill_approval_version = bookkaro.booking_final_bills.bill_approval_version + 1,
             version = bookkaro.booking_final_bills.version + 1,
             updated_at = now()
         RETURNING id, version`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          origMinor,
          dto.finalAmountMinor,
          JSON.stringify(dto.lineItems ?? []),
          dto.adjustmentReason ?? null,
          dto.providerReportedPaidMinor ?? null,
        ],
      );

      await client.query(
        'UPDATE bookkaro.bookings SET version=version+1,updated_at=now() WHERE id=$1',
        [booking.id],
      );
      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingFinalBillSubmitted', $3::jsonb)`,
        [
          booking.id,
          booking.version + 1,
          JSON.stringify({
            bookingId: booking.id,
            billId: ins.rows[0]!.id,
            finalAmountMinor: dto.finalAmountMinor,
          }),
        ],
      );

      const res = {
        bookingVersion: booking.version + 1,
        billId: ins.rows[0]!.id,
        version: ins.rows[0]!.version,
        paymentReportLabel: 'PROVIDER_REPORTED_NOT_GATEWAY_VERIFIED',
      };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        ins.rows[0]!.id,
        200,
        res,
      );
      return res;
    });
  }

  async customerBillDecision(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: CustomerBillDecisionDto,
  ) {
    const operation = `CUSTOMER_BILL_DECISION:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{ customer_id: string; version: number }>(
        `SELECT customer_id, version FROM bookkaro.bookings WHERE id = $1`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      if (bRes.rows[0]!.customer_id !== principal.userId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Only the owning customer can approve or acknowledge the final bill.',
        });
      }
      if (replay) return replay;

      const upd = await client.query(
        `UPDATE bookkaro.booking_final_bills
         SET customer_acknowledged_at = CASE WHEN $3 THEN now() ELSE customer_acknowledged_at END,
             customer_bill_approved_at = CASE WHEN $4 THEN now() ELSE customer_bill_approved_at END,
             version = version + 1,
             updated_at = now()
         WHERE booking_id = $1 AND version = $2
         RETURNING id, customer_acknowledged_at, customer_bill_approved_at, version`,
        [bookingId, dto.expectedBillVersion, dto.acknowledgeService, dto.approveChangedAmount],
      );

      if (upd.rows.length === 0) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Final bill not found or version mismatch.',
        });
      }

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingFinalBillDecided', $3::jsonb)`,
        [
          bookingId,
          bRes.rows[0]!.version,
          JSON.stringify({
            bookingId,
            billId: upd.rows[0]!.id,
            acknowledgeService: dto.acknowledgeService,
            approveChangedAmount: dto.approveChangedAmount,
          }),
        ],
      );

      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        bookingId,
        200,
        upd.rows[0],
      );
      return upd.rows[0];
    });
  }

  async completeBooking(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: CompleteBookingDto,
  ) {
    const operation = `COMPLETE_BOOKING:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        booking_ref: string;
        provider_id: string;
        branch_id: string;
        category_code: LaunchCategory;
        state: string;
        ends_at: Date;
        price_snapshot: { amountMinor?: number };
        version: number;
      }>(
        `SELECT id, booking_ref, provider_id, branch_id, category_code, state, ends_at, price_snapshot, version
         FROM bookkaro.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      const matchedRole = authorizeOrThrow(principal, 'BOOKING_DECIDE', {
        providerId: booking.provider_id,
        branchId: booking.branch_id,
      });

      if (replay) return replay;

      if (booking.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale version: expected ${dto.expectedVersion}, current ${booking.version}.`,
        });
      }
      if (booking.state !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'INVALID_TRANSITION',
          message: `Booking in state ${booking.state} cannot be completed.`,
        });
      }

      const [nowRes, fulfilRes, billRes] = await Promise.all([
        client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`),
        client.query<{ event_kind: FulfilmentEventKind }>(
          `SELECT event_kind FROM bookkaro.booking_fulfilment_events WHERE booking_id = $1`,
          [booking.id],
        ),
        client.query<{
          version: number;
          final_amount_minor: string;
          customer_acknowledged_at: Date | null;
          customer_bill_approved_at: Date | null;
        }>(
          `SELECT version, final_amount_minor, customer_acknowledged_at, customer_bill_approved_at
           FROM bookkaro.booking_final_bills WHERE booking_id = $1`,
          [booking.id],
        ),
      ]);

      const bill = billRes.rows[0];
      const exception = dto.exceptionTicketId
        ? await client.query(
            `SELECT 1 FROM bookkaro.support_tickets WHERE id=$1 AND booking_id=$2
         AND issue_type='EARLY_FULFILMENT_REVIEW' AND status='RESOLVED' AND resolution_code='APPROVED'`,
            [dto.exceptionTicketId, booking.id],
          )
        : null;
      const check = validateCompletionEligibility({
        category: booking.category_code,
        fulfilmentKinds: fulfilRes.rows.map((r) => r.event_kind),
        scheduledServiceEndMs: booking.ends_at.getTime(),
        dbNowMs: new Date(nowRes.rows[0]!.now).getTime(),
        hasExceptionTicket: Boolean(exception?.rows.length),
        originalEstimateMinor: booking.price_snapshot?.amountMinor ?? 0,
        finalAmountMinor: bill ? Number(bill.final_amount_minor) : null,
        customerBillApproved: Boolean(bill?.customer_bill_approved_at),
        customerAcknowledged: Boolean(bill?.customer_acknowledged_at),
      });

      if (!check.ok) {
        throw new ConflictException({ code: check.code, message: check.message });
      }

      // Note: Do NOT release resource_reservations or hotel_nightly_allocations on COMPLETED
      // so restaurant turnover, salon cleanup, and historical room-night evidence stay protected.
      const nextVersion = booking.version + 1;
      await client.query(
        `UPDATE bookkaro.bookings SET state = 'COMPLETED', version = $2, updated_at = now() WHERE id = $1`,
        [booking.id, nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.booking_events (
           booking_id, provider_id, branch_id, aggregate_version, event_type,
           actor_id, actor_role, previous_state, new_state
         ) VALUES ($1, $2, $3, $4, 'BOOKING_COMPLETED', $5, $6, 'CONFIRMED', 'COMPLETED')`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          nextVersion,
          principal.userId,
          matchedRole,
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingCompleted', $3::jsonb)`,
        [
          booking.id,
          nextVersion,
          JSON.stringify({
            bookingId: booking.id,
            bookingRef: booking.booking_ref,
            completionVersion: nextVersion,
            finalBillVersion: bill?.version ?? null,
            expectedFinalBillVersion: bill?.version ?? null,
            fulfilmentEvidenceVerified: true,
            billComponents:
              !bill || Number(bill.final_amount_minor) === booking.price_snapshot.amountMinor
                ? {
                    [booking.category_code === 'HOTEL_STAY'
                      ? 'stayChargeMinor'
                      : booking.category_code === 'RESTAURANT_TABLE'
                        ? 'reservationChargeMinor'
                        : 'serviceChargeMinor']: booking.price_snapshot.amountMinor,
                  }
                : null,
            finalAmountMinor: bill ? Number(bill.final_amount_minor) : null,
          }),
        ],
      );

      const res = {
        id: booking.id,
        bookingRef: booking.booking_ref,
        state: 'COMPLETED',
        version: nextVersion,
      };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        booking.id,
        200,
        res,
      );
      return res;
    });
  }

  async recordNoShow(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: NoShowBookingDto,
  ) {
    if (!dto?.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'A customer-safe reason is required for no-show.',
      });
    }

    const operation = `NOSHOW_BOOKING:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replay } = await this.checkIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        payloadHash,
      );

      const bRes = await client.query<{
        id: string;
        booking_ref: string;
        provider_id: string;
        branch_id: string;
        category_code: LaunchCategory;
        state: string;
        starts_at: Date;
        policy_snapshot: { terms_json?: { noShowGraceMinutes?: number } };
        version: number;
      }>(
        `SELECT id, booking_ref, provider_id, branch_id, category_code, state, starts_at, policy_snapshot, version
         FROM bookkaro.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;

      const matchedRole = authorizeOrThrow(principal, 'BOOKING_DECIDE', {
        providerId: booking.provider_id,
        branchId: booking.branch_id,
      });

      if (replay) return replay;

      if (booking.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale version: expected ${dto.expectedVersion}, current ${booking.version}.`,
        });
      }
      if (booking.state !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'INVALID_TRANSITION',
          message: `Booking in state ${booking.state} cannot be marked NO_SHOW.`,
        });
      }

      const [nowRes, fulfilRes] = await Promise.all([
        client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`),
        client.query<{ event_kind: FulfilmentEventKind }>(
          `SELECT event_kind FROM bookkaro.booking_fulfilment_events WHERE booking_id = $1`,
          [booking.id],
        ),
      ]);

      const graceMinutes =
        typeof booking.policy_snapshot?.terms_json?.noShowGraceMinutes === 'number'
          ? booking.policy_snapshot.terms_json.noShowGraceMinutes
          : null;

      const check = validateNoShowEligibility({
        category: booking.category_code,
        fulfilmentKinds: fulfilRes.rows.map((r) => r.event_kind),
        startsAtMs: booking.starts_at.getTime(),
        dbNowMs: new Date(nowRes.rows[0]!.now).getTime(),
        configuredGraceMinutes: graceMinutes,
      });
      if (!check.ok) {
        throw new ConflictException({ code: check.code, message: check.message });
      }

      // Release interval allocations for Restaurant/Salon on no-show (never emits completed-service billing)
      if (booking.category_code !== 'HOTEL_STAY') {
        await client.query(
          `UPDATE bookkaro.resource_reservations
           SET released_at = now(), reason = $2, version = version + 1
           WHERE booking_id = $1 AND released_at IS NULL`,
          [booking.id, `NO_SHOW: ${dto.reason.trim()}`],
        );
      }

      const nextVersion = booking.version + 1;
      await client.query(
        `UPDATE bookkaro.bookings SET state = 'NO_SHOW', version = $2, updated_at = now() WHERE id = $1`,
        [booking.id, nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.booking_events (
           booking_id, provider_id, branch_id, aggregate_version, event_type,
           actor_id, actor_role, previous_state, new_state, reason
         ) VALUES ($1, $2, $3, $4, 'BOOKING_NO_SHOW', $5, $6, 'CONFIRMED', 'NO_SHOW', $7)`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          nextVersion,
          principal.userId,
          matchedRole,
          dto.reason.trim(),
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingNoShow', $3::jsonb)`,
        [
          booking.id,
          nextVersion,
          JSON.stringify({ bookingId: booking.id, bookingRef: booking.booking_ref }),
        ],
      );

      const res = {
        id: booking.id,
        bookingRef: booking.booking_ref,
        state: 'NO_SHOW',
        version: nextVersion,
      };
      await this.finishIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        booking.id,
        200,
        res,
      );
      return res;
    });
  }
}
