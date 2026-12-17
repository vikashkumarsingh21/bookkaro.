import type { StoredResponsePolicy } from './response-policy.js';
import { eligibleUnits } from './candidates.js';
import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  AuthenticatedPrincipal,
  BookingDecisionCommandDto,
  BookingSummaryDto,
  CreateBookingCommandDto,
  CreateManualBlockDto,
  LaunchCategory,
} from '@bookkaro/contracts';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { enumerateStayDates } from '../catalogue/catalogue-validators.js';
import { DatabaseService } from '../db/database.service.js';
import { calculateStaffedResponseDeadline, type StaffedResponsePolicy } from './deadline.js';
import { resolveBookingReview } from './review.js';
import { hashCanonicalPayload } from './idempotency.js';

const DEFAULT_STAFFED_POLICY: StaffedResponsePolicy = {
  timeZone: 'Asia/Kolkata',
  staffedResponseMinutes: 30,
  cutoffMinutesBeforeStart: 15,
  weeklyResponseWindows: {
    0: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    1: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    2: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    3: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    4: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    5: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    6: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
  },
};

function isRetryablePgError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === '40001' || code === '40P01';
}

function isExclusionViolation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === '23P01';
}

@Injectable()
export class BookingEngineService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async runWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (!isRetryablePgError(err) || attempt === 3) {
          throw err;
        }
      }
    }
    throw lastError;
  }

  /**
   * Common locking protocol: acquires a branch-scoped transaction advisory lock
   * so stock/table/staff/calendar/closure writers serialize against accept & block commands.
   */
  private async acquireBranchLock(client: PoolClient, branchId: string): Promise<void> {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [branchId]);
  }

  private async checkAndLockIdempotency(
    client: PoolClient,
    principalId: string,
    operation: string,
    idempotencyKey: string,
    payloadHash: string,
  ): Promise<{ replayResponse: unknown | null }> {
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
          message: 'Idempotency-Key was already used with a different request payload.',
        });
      }
      if (row.status === 'COMPLETED' && row.response_snapshot) {
        return { replayResponse: row.response_snapshot };
      }
      throw new ConflictException({
        code: 'STATE_CONFLICT',
        message: 'A matching request with this Idempotency-Key is currently in progress.',
      });
    }

    await client.query(
      `INSERT INTO bookkaro.idempotency_records (
         principal_id, operation, idempotency_key, payload_hash, status
       ) VALUES ($1, $2, $3, $4, 'IN_PROGRESS')`,
      [principalId, operation, idempotencyKey, payloadHash],
    );
    return { replayResponse: null };
  }

  private async completeIdempotency(
    client: PoolClient,
    principalId: string,
    operation: string,
    idempotencyKey: string,
    resourceId: string,
    responseCode: number,
    responseSnapshot: unknown,
  ): Promise<void> {
    await client.query(
      `UPDATE bookkaro.idempotency_records
       SET status = 'COMPLETED',
           resource_id = $4,
           response_code = $5,
           response_snapshot = $6::jsonb
       WHERE principal_id = $1 AND operation = $2 AND idempotency_key = $3`,
      [
        principalId,
        operation,
        idempotencyKey,
        resourceId,
        responseCode,
        JSON.stringify(responseSnapshot),
      ],
    );
  }

  async createBookingRequest(
    principal: AuthenticatedPrincipal,
    idempotencyKey: string,
    dto: CreateBookingCommandDto,
  ): Promise<BookingSummaryDto> {
    if (!principal.phoneVerified) {
      throw new ConflictException({
        code: 'PHONE_VERIFICATION_REQUIRED',
        message: 'Verified customer phone is required before submitting a booking request.',
      });
    }

    if (!dto?.selection || !dto.reviewedVersions || !dto.providerId || !dto.branchId) {
      throw new BadRequestException('Booking selection and reviewed versions are required.');
    }
    const operation = 'CREATE_BOOKING';
    const payloadHash = hashCanonicalPayload(dto);

    return this.runWithRetry(() =>
      this.db.withTransaction(async (client) => {
        const { replayResponse } = await this.checkAndLockIdempotency(
          client,
          principal.userId,
          operation,
          idempotencyKey,
          payloadHash,
        );
        if (replayResponse) {
          return replayResponse as BookingSummaryDto;
        }

        const provBranchRes = await client.query<{
          provider_id: string;
          primary_category: LaunchCategory;
          provider_status: string;
          branch_status: string;
          timezone: string;
          response_policy: StoredResponsePolicy | null;
        }>(
          `SELECT p.id AS provider_id, p.primary_category, p.status AS provider_status,
                  b.status AS branch_status, b.timezone, b.response_policy
           FROM bookkaro.providers p
           JOIN bookkaro.branches b ON b.provider_id = p.id
           WHERE p.id = $1 AND b.id = $2`,
          [dto.providerId, dto.branchId],
        );

        if (provBranchRes.rows.length === 0) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider branch not found.' });
        }

        const pb = provBranchRes.rows[0]!;
        if (pb.provider_status !== 'PUBLISHED' || pb.branch_status !== 'ACTIVE') {
          throw new ConflictException({
            code: 'STATE_CONFLICT',
            message: 'Provider branch is not published or active for booking requests.',
          });
        }
        if (pb.primary_category !== dto.selection.category) {
          throw new BadRequestException({
            code: 'VALIDATION_FAILED',
            message: 'Selection category does not match the branch category.',
          });
        }

        // Require exactly one active signed commercial agreement
        const agrRes = await client.query<{
          id: string;
          plan_version_id: string;
          mode: string;
          billing_status: string | null;
          rate_fraction: string | null;
          subscription_minor: string | null;
          rules_snapshot: Record<string, unknown>;
        }>(
          `SELECT a.id, a.plan_version_id, a.rate_fraction, a.subscription_minor, a.rules_snapshot,
                  COALESCE(a.model_type, plan.mode) AS mode,
                  a.billing_status
           FROM bookkaro.provider_agreements a JOIN bookkaro.commercial_plan_versions plan ON plan.id = a.plan_version_id
           WHERE a.provider_id = $1 AND a.status = 'ACTIVE' AND accepted_at IS NOT NULL
             AND effective_range @> now()`,
          [dto.providerId],
        );
        if (agrRes.rows.length !== 1) {
          throw new ConflictException({
            code: 'STATE_CONFLICT',
            message: 'Provider lacks a single active signed commercial agreement.',
          });
        }
        const agreement = agrRes.rows[0]!;
        if (agreement.billing_status === 'PAUSED_OVERDUE') {
          throw new ConflictException({
            code: 'PROVIDER_BILLING_PAUSED',
            message:
              'New booking requests are paused because this provider has an overdue invoice past the 7-day grace period.',
          });
        }
        const overdueRes = await client.query<{ id: string }>(
          `SELECT pi.id
           FROM bookkaro.provider_invoices pi
           WHERE pi.provider_id = $1
             AND pi.status IN ('ISSUED', 'OVERDUE')
             AND COALESCE(pi.due_at, pi.due_date::timestamptz) IS NOT NULL
             AND COALESCE(pi.due_at, pi.due_date::timestamptz) + interval '7 days' < now()
             AND pi.total_minor > COALESCE(
               (SELECT SUM(ra.allocated_minor)
                FROM bookkaro.receipt_allocations ra
                WHERE ra.invoice_id = pi.id),
               0
             )
           LIMIT 1`,
          [dto.providerId],
        );
        if (overdueRes.rows.length > 0) {
          throw new ConflictException({
            code: 'PROVIDER_BILLING_PAUSED',
            message:
              'New booking requests are paused because this provider has an overdue invoice past the 7-day grace period.',
          });
        }
        const calculationRules = agreement.rules_snapshot.calculationRules as
          | Record<string, unknown>
          | undefined;
        const roundingRules = agreement.rules_snapshot.roundingRules as
          | Record<string, unknown>
          | undefined;

        const review = await resolveBookingReview(client, dto, pb.timezone);
        const { startsAt, endsAt, totalMinor: serverEstimateMinor } = review;
        const dbNow = (await client.query<{ now: Date }>('SELECT clock_timestamp() AS now'))
          .rows[0]!.now;

        if (!pb.response_policy) {
          throw new UnprocessableEntityException({
            code: 'POLICY_DISALLOWS',
            message:
              'This branch must configure its response hours and cutoff before accepting requests.',
          });
        }
        const policy = pb.response_policy;
        let responseDeadline: Date;
        try {
          responseDeadline = calculateStaffedResponseDeadline(dbNow, startsAt, {
            ...policy,
            closedDates: new Set(policy.closedDates),
            timeZone: pb.timezone,
          });
        } catch (err) {
          throw new BadRequestException({
            code: 'VALIDATION_FAILED',
            message: err instanceof Error ? err.message : 'No valid response window before cutoff.',
          });
        }

        const bookingRef = `BK-${randomBytes(4).toString('hex').toUpperCase()}`;

        const insRes = await client.query<{ id: string }>(
          `INSERT INTO bookkaro.bookings (
             booking_ref, customer_id, provider_id, branch_id, category_code, state,
             starts_at, ends_at, response_deadline, timezone_snapshot,
             price_snapshot, policy_snapshot, agreement_snapshot, category_snapshot, selection_json, version
           ) VALUES (
             $1, $2, $3, $4, $5, 'REQUESTED',
             $6, $7, $8, $9,
             $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb, 1
           )
           RETURNING id`,
          [
            bookingRef,
            principal.userId,
            dto.providerId,
            dto.branchId,
            pb.primary_category,
            startsAt.toISOString(),
            endsAt.toISOString(),
            responseDeadline.toISOString(),
            pb.timezone,
            JSON.stringify({ currency: 'INR', amountMinor: serverEstimateMinor }),
            JSON.stringify({
              id: review.offer.policy_version_id,
              terms_json: review.offer.terms,
              responsePolicy: pb.response_policy ?? DEFAULT_STAFFED_POLICY,
            }),
            JSON.stringify({
              ...agreement.rules_snapshot,
              ...agreement,
              agreementId: agreement.id,
              planVersionId: agreement.plan_version_id,
              rateFraction: agreement.rate_fraction,
              roundingMode: roundingRules?.mode,
              includeExtras: calculationRules?.includeExtras === true,
              includeRestaurantMeals: calculationRules?.includeRestaurantMeals === true,
            }),
            JSON.stringify({
              categoryFormVersion: review.offer.form_version,
              ratePlanVersionId: review.offer.rate_id,
              details: review.offer.details,
            }),
            JSON.stringify({
              ...dto.selection,
              bufferBefore: review.bufferBefore,
              bufferAfter: review.bufferAfter,
            }),
          ],
        );
        const bookingId = insRes.rows[0]!.id;

        if (pb.primary_category === 'HOTEL_STAY') {
          const sel = dto.selection as {
            roomTypeId: string;
            roomCount: number;
            adults: number;
            children?: number;
            checkInDate: string;
            checkOutDate: string;
          };
          await client.query(
            `INSERT INTO bookkaro.hotel_stay_details (
               booking_id, provider_id, branch_id, room_type_id,
               room_count, adults, children, check_in_date, check_out_date
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9::date)`,
            [
              bookingId,
              dto.providerId,
              dto.branchId,
              sel.roomTypeId,
              sel.roomCount,
              sel.adults,
              sel.children ?? 0,
              sel.checkInDate,
              sel.checkOutDate,
            ],
          );
        } else if (pb.primary_category === 'RESTAURANT_TABLE' && dto.selection.category === 'RESTAURANT_TABLE') {
          await client.query(
            `INSERT INTO bookkaro.restaurant_booking_details (
               booking_id, provider_id, branch_id, session_rule_id, party_size, seating_preference
             ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              bookingId,
              dto.providerId,
              dto.branchId,
              dto.selection.sessionId,
              dto.selection.partySize,
              dto.selection.seatingPreference ?? null,
            ],
          );
        }

        await this.audit.record(
          {
            actorId: principal.userId,
            actorRole: 'CUSTOMER',
            providerId: dto.providerId,
            action: 'BOOKING_REQUESTED',
            targetType: 'bookings',
            targetId: bookingId,
            correlationId: idempotencyKey,
            redactedAfter: { bookingRef, category: pb.primary_category },
          },
          client,
        );

        await client.query(
          `INSERT INTO bookkaro.booking_events (
             booking_id, provider_id, branch_id, aggregate_version, event_type,
             actor_id, actor_role, previous_state, new_state, safe_payload
           ) VALUES ($1, $2, $3, 1, 'BOOKING_REQUESTED', $4, 'CUSTOMER', NULL, 'REQUESTED', '{}'::jsonb)`,
          [bookingId, dto.providerId, dto.branchId, principal.userId],
        );

        await client.query(
          `INSERT INTO bookkaro.outbox_events (
             aggregate_id, aggregate_type, aggregate_version, event_type, payload
           ) VALUES ($1, 'BOOKING', 1, 'BookingRequested', $2::jsonb)`,
          [
            bookingId,
            JSON.stringify({
              bookingId,
              bookingRef,
              providerId: dto.providerId,
              branchId: dto.branchId,
              responseDeadlineUtc: responseDeadline.toISOString(),
            }),
          ],
        );

        const summary: BookingSummaryDto = {
          id: bookingId,
          bookingRef,
          providerId: dto.providerId,
          branchId: dto.branchId,
          category: pb.primary_category,
          state: 'REQUESTED',
          version: 1,
          capacityReserved: false,
          startsAtUtc: startsAt.toISOString(),
          endsAtUtc: endsAt.toISOString(),
          responseDeadlineUtc: responseDeadline.toISOString(),
          branchTimezone: pb.timezone,
          estimate:
            serverEstimateMinor !== null
              ? { currency: 'INR', amountMinor: serverEstimateMinor }
              : null,
          paymentMode: 'PAY_AT_PROVIDER',
          selection: dto.selection as unknown as Record<string, unknown>,
        };

        await this.completeIdempotency(
          client,
          principal.userId,
          operation,
          idempotencyKey,
          bookingId,
          201,
          summary,
        );

        return summary;
      }),
    );
  }

  async acceptBookingRequest(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: BookingDecisionCommandDto,
  ): Promise<BookingSummaryDto> {
    const operation = `ACCEPT_BOOKING:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.runWithRetry(() =>
      this.db.withTransaction(async (client) => {
        const { replayResponse } = await this.checkAndLockIdempotency(
          client,
          principal.userId,
          operation,
          idempotencyKey,
          payloadHash,
        );

        // Lock booking first to discover providerId/branchId for fresh authorization
        const bRes = await client.query<{
          id: string;
          booking_ref: string;
          provider_id: string;
          branch_id: string;
          category_code: LaunchCategory;
          state: string;
          starts_at: Date;
          ends_at: Date;
          response_deadline: Date;
          timezone_snapshot: string;
          price_snapshot: { amountMinor: number | null };
          selection_json: Record<string, unknown>;
          version: number;
        }>(
          `SELECT id, booking_ref, provider_id, branch_id, category_code, state,
                  starts_at, ends_at, response_deadline, timezone_snapshot,
                  price_snapshot, selection_json, version
           FROM bookkaro.bookings
           WHERE id = $1
           FOR UPDATE`,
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

        if (replayResponse) {
          return replayResponse as BookingSummaryDto;
        }

        await this.acquireBranchLock(client, booking.branch_id);

        const open = await client.query(
          'SELECT 1 FROM bookkaro_public.published_branches WHERE branch_id=$1 AND provider_id=$2',
          [booking.branch_id, booking.provider_id],
        );
        if (!open.rowCount)
          throw new ConflictException('Branch is no longer accepting new bookings.');
        // Re-check fresh DB clock AFTER lock waits
        const nowRes = await client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`);
        const dbNowMs = new Date(nowRes.rows[0]!.now).getTime();

        if (booking.version !== dto.expectedVersion) {
          throw new ConflictException({
            code: 'VERSION_CONFLICT',
            message: `Stale version: expected ${dto.expectedVersion}, current ${booking.version} (${booking.state}).`,
          });
        }
        if (booking.state !== 'REQUESTED') {
          throw new ConflictException({
            code: 'STATE_CONFLICT',
            message: `Booking is in state ${booking.state} and cannot be accepted.`,
          });
        }
        if (dbNowMs >= new Date(booking.response_deadline).getTime()) {
          throw new ConflictException({
            code: 'STATE_CONFLICT',
            message: 'Response deadline has passed; expired request cannot be accepted.',
          });
        }

        // Category-specific atomic allocation
        if (booking.category_code === 'HOTEL_STAY') {
          const sel = booking.selection_json as {
            roomTypeId: string;
            checkInDate: string;
            checkOutDate: string;
            roomCount: number;
          };
          const dates = enumerateStayDates(sel.checkInDate, sel.checkOutDate);

          // Lock all required inventory buckets in canonical ascending date order
          const invRes = await client.query<{
            stay_date: string;
            total_units: number;
            allocated_units: number;
          }>(
            `SELECT to_char(stay_date, 'YYYY-MM-DD') AS stay_date, total_units, allocated_units
             FROM bookkaro.hotel_nightly_inventory
             WHERE room_type_id = $1 AND provider_id = $2 AND branch_id = $3 AND stay_date = ANY($4::date[])
             ORDER BY stay_date ASC
             FOR UPDATE`,
            [sel.roomTypeId, booking.provider_id, booking.branch_id, dates],
          );

          if (invRes.rows.length !== dates.length) {
            throw new ConflictException({
              code: 'INVENTORY_CONFLICT',
              message: 'One or more stay nights lack configured inventory.',
            });
          }
          for (const row of invRes.rows) {
            if (row.total_units - row.allocated_units < sel.roomCount) {
              throw new ConflictException({
                code: 'INVENTORY_CONFLICT',
                message: `Insufficient room stock on ${row.stay_date}.`,
              });
            }
          }

          for (const stayDate of dates) {
            await client.query(
              `UPDATE bookkaro.hotel_nightly_inventory
               SET allocated_units = allocated_units + $4, version = version + 1, updated_at = now()
               WHERE room_type_id = $1 AND stay_date = $2::date AND provider_id = $3`,
              [sel.roomTypeId, stayDate, booking.provider_id, sel.roomCount],
            );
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
          // RESTAURANT_TABLE or SALON_APPOINTMENT: allocate into resource_reservations using SAVEPOINT per candidate
          const occupiedStart = new Date(
            booking.starts_at.getTime() - Number(booking.selection_json.bufferBefore ?? 0) * 60000,
          );
          const occupiedEnd = new Date(
            booking.ends_at.getTime() + Number(booking.selection_json.bufferAfter ?? 0) * 60000,
          );
          const candidateQuery = await eligibleUnits(
            client,
            booking.category_code,
            booking.branch_id,
            booking.selection_json,
            occupiedStart,
            occupiedEnd,
          );
          let allocated = false;
          for (const cand of candidateQuery.rows) {
            await client.query('SAVEPOINT sp_alloc');
            try {
              await client.query(
                `INSERT INTO bookkaro.resource_reservations (
                   provider_id, branch_id, capacity_unit_id, booking_id, occupied_range
                 ) VALUES ($1, $2, $3, $4, tstzrange($5::timestamptz, $6::timestamptz, '[)'))`,
                [
                  booking.provider_id,
                  booking.branch_id,
                  cand.id,
                  booking.id,
                  occupiedStart,
                  occupiedEnd,
                ],
              );
              await client.query('RELEASE SAVEPOINT sp_alloc');
              allocated = true;
              break;
            } catch (err) {
              await client.query('ROLLBACK TO SAVEPOINT sp_alloc');
              if (!isExclusionViolation(err)) {
                throw err;
              }
            }
          }

          if (!allocated) {
            throw new ConflictException({
              code: 'INVENTORY_CONFLICT',
              message: 'No eligible table or staff capacity remains for the requested interval.',
            });
          }
        }

        const nextVersion = booking.version + 1;
        await client.query(
          `UPDATE bookkaro.bookings
           SET state = 'CONFIRMED', version = $2, updated_at = now()
           WHERE id = $1`,
          [booking.id, nextVersion],
        );

        // ACCEPTED is a committed history event alongside CONFIRMED, never a standalone customer state
        await client.query(
          `INSERT INTO bookkaro.booking_events (
             booking_id, provider_id, branch_id, aggregate_version, event_type,
             actor_id, actor_role, previous_state, new_state
           ) VALUES ($1, $2, $3, $4, 'ACCEPTED', $5, $6, 'REQUESTED', 'CONFIRMED')`,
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
           ) VALUES ($1, 'BOOKING', $2, 'BookingConfirmed', $3::jsonb)`,
          [
            booking.id,
            nextVersion,
            JSON.stringify({
              bookingId: booking.id,
              bookingRef: booking.booking_ref,
              providerId: booking.provider_id,
              branchId: booking.branch_id,
            }),
          ],
        );

        await this.audit.record(
          {
            actorId: principal.userId,
            actorRole: matchedRole,
            providerId: booking.provider_id,
            action: 'BOOKING_CONFIRMED',
            targetType: 'bookings',
            targetId: booking.id,
            correlationId: idempotencyKey,
            redactedAfter: { state: 'CONFIRMED', version: nextVersion },
          },
          client,
        );

      const summary: BookingSummaryDto = {
          id: booking.id,
          bookingRef: booking.booking_ref,
          providerId: booking.provider_id,
          branchId: booking.branch_id,
          category: booking.category_code,
          state: 'CONFIRMED',
          version: nextVersion,
          capacityReserved: true,
          startsAtUtc: booking.starts_at.toISOString(),
          endsAtUtc: booking.ends_at.toISOString(),
          responseDeadlineUtc: booking.response_deadline.toISOString(),
          branchTimezone: booking.timezone_snapshot,
          estimate:
            booking.price_snapshot?.amountMinor !== null &&
            booking.price_snapshot?.amountMinor !== undefined
              ? { currency: 'INR', amountMinor: booking.price_snapshot.amountMinor }
              : null,
          paymentMode: 'PAY_AT_PROVIDER',
          selection: booking.selection_json,
        };

        await this.completeIdempotency(
          client,
          principal.userId,
          operation,
          idempotencyKey,
          booking.id,
          200,
          summary,
        );

        return summary;
      }),
    );
  }

  async declineBookingRequest(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    idempotencyKey: string,
    dto: BookingDecisionCommandDto,
  ): Promise<BookingSummaryDto> {
    if (!dto.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'A customer-safe decline reason is required.',
      });
    }

    const operation = `DECLINE_BOOKING:${bookingId}`;
    const payloadHash = hashCanonicalPayload(dto);

    return this.db.withTransaction(async (client) => {
      const { replayResponse } = await this.checkAndLockIdempotency(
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
        ends_at: Date;
        response_deadline: Date;
        timezone_snapshot: string;
        price_snapshot: { amountMinor: number | null };
        selection_json: Record<string, unknown>;
        version: number;
      }>(
        `SELECT id, booking_ref, provider_id, branch_id, category_code, state,
                starts_at, ends_at, response_deadline, timezone_snapshot,
                price_snapshot, selection_json, version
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

      if (replayResponse) {
        return replayResponse as BookingSummaryDto;
      }

      if (booking.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale version: expected ${dto.expectedVersion}, current ${booking.version}.`,
        });
      }
      if (booking.state !== 'REQUESTED') {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: `Booking is in state ${booking.state} and cannot be declined.`,
        });
      }

      const nextVersion = booking.version + 1;
      await client.query(
        `UPDATE bookkaro.bookings
         SET state = 'DECLINED', decline_reason = $2, version = $3, updated_at = now()
         WHERE id = $1`,
        [booking.id, dto.reason!.trim(), nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.booking_events (
           booking_id, provider_id, branch_id, aggregate_version, event_type,
           actor_id, actor_role, previous_state, new_state, reason
         ) VALUES ($1, $2, $3, $4, 'BOOKING_DECLINED', $5, $6, 'REQUESTED', 'DECLINED', $7)`,
        [
          booking.id,
          booking.provider_id,
          booking.branch_id,
          nextVersion,
          principal.userId,
          matchedRole,
          dto.reason!.trim(),
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingDeclined', $3::jsonb)`,
        [
          booking.id,
          nextVersion,
          JSON.stringify({ bookingId: booking.id, bookingRef: booking.booking_ref }),
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId: booking.provider_id,
          action: 'BOOKING_DECLINED',
          targetType: 'bookings',
          targetId: booking.id,
          correlationId: idempotencyKey,
          reason: dto.reason!.trim(),
          redactedAfter: { state: 'DECLINED', version: nextVersion },
        },
        client,
      );

      const summary: BookingSummaryDto = {
        id: booking.id,
        bookingRef: booking.booking_ref,
        providerId: booking.provider_id,
        branchId: booking.branch_id,
        category: booking.category_code,
        state: 'DECLINED',
        version: nextVersion,
        capacityReserved: false,
        startsAtUtc: booking.starts_at.toISOString(),
        endsAtUtc: booking.ends_at.toISOString(),
        responseDeadlineUtc: booking.response_deadline.toISOString(),
        branchTimezone: booking.timezone_snapshot,
        estimate:
          booking.price_snapshot?.amountMinor !== null &&
          booking.price_snapshot?.amountMinor !== undefined
            ? { currency: 'INR', amountMinor: booking.price_snapshot.amountMinor }
            : null,
        paymentMode: 'PAY_AT_PROVIDER',
        selection: booking.selection_json,
      };

      await this.completeIdempotency(
        client,
        principal.userId,
        operation,
        idempotencyKey,
        booking.id,
        200,
        summary,
      );

      return summary;
    });
  }

  async createManualBlock(
    principal: AuthenticatedPrincipal,
    providerId: string,
    branchId: string,
    dto: CreateManualBlockDto,
    idempotencyKey?: string,
  ) {
    const matchedRole = authorizeOrThrow(principal, 'MANUAL_BLOCK_MANAGE', {
      providerId,
      branchId,
    });

    if (idempotencyKey) {
      const existing = await this.db.query<{
        payload_hash: string;
        response_snapshot: unknown;
      }>(
        `SELECT payload_hash, response_snapshot
         FROM bookkaro.idempotency_records
         WHERE principal_id = $1 AND operation = $2 AND idempotency_key = $3`,
        [principal.userId, `MANUAL_BLOCK_CREATE:${branchId}`, idempotencyKey],
      );
      const reqHash = hashCanonicalPayload(dto);
      if (existing.rows.length > 0) {
        if (existing.rows[0]!.payload_hash !== reqHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'Idempotency-Key was reused with a different manual block payload.',
          });
        }
        return existing.rows[0]!.response_snapshot;
      }
      await this.db.query(
        `INSERT INTO bookkaro.idempotency_records (
           principal_id, operation, idempotency_key, payload_hash, status
         ) VALUES ($1, $2, $3, $4, 'IN_PROGRESS')
         ON CONFLICT DO NOTHING`,
        [principal.userId, `MANUAL_BLOCK_CREATE:${branchId}`, idempotencyKey, reqHash],
      );
    }

    if (!dto.reason?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'reason is required.' });
    }

    const blockRef = `BLK-${randomBytes(4).toString('hex').toUpperCase()}`;

    return this.db.withTransaction(async (client) => {
      await this.acquireBranchLock(client, branchId);

      const blkRes = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.manual_blocks (
           block_ref, provider_id, branch_id, category_code, reason, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [blockRef, providerId, branchId, dto.category, dto.reason.trim(), principal.userId],
      );
      const blockId = blkRes.rows[0]!.id;

      if (dto.category === 'HOTEL_STAY') {
        const dates = enumerateStayDates(dto.checkInDate, dto.checkOutDate);
        const invRes = await client.query<{
          stay_date: string;
          total_units: number;
          allocated_units: number;
        }>(
          `SELECT to_char(stay_date, 'YYYY-MM-DD') AS stay_date, total_units, allocated_units
           FROM bookkaro.hotel_nightly_inventory
           WHERE room_type_id = $1 AND provider_id = $2 AND branch_id = $3 AND stay_date = ANY($4::date[])
           ORDER BY stay_date ASC
           FOR UPDATE`,
          [dto.roomTypeId, providerId, branchId, dates],
        );

        if (invRes.rows.length !== dates.length) {
          throw new ConflictException({
            code: 'INVENTORY_CONFLICT',
            message: 'Missing hotel inventory bucket for one or more block dates.',
          });
        }
        for (const r of invRes.rows) {
          if (r.total_units - r.allocated_units < dto.units) {
            throw new ConflictException({
              code: 'INVENTORY_CONFLICT',
              message: `Insufficient remaining rooms on ${r.stay_date} for manual block.`,
            });
          }
        }
        for (const stayDate of dates) {
          await client.query(
            `UPDATE bookkaro.hotel_nightly_inventory
             SET allocated_units = allocated_units + $4, version = version + 1, updated_at = now()
             WHERE room_type_id = $1 AND stay_date = $2::date AND provider_id = $3`,
            [dto.roomTypeId, stayDate, providerId, dto.units],
          );
          await client.query(
            `INSERT INTO bookkaro.hotel_nightly_allocations (
               provider_id, branch_id, room_type_id, stay_date, manual_block_id, units
             ) VALUES ($1, $2, $3, $4::date, $5, $6)`,
            [providerId, branchId, dto.roomTypeId, stayDate, blockId, dto.units],
          );
        }
      } else {
        try {
          await client.query(
            `INSERT INTO bookkaro.resource_reservations (
               provider_id, branch_id, capacity_unit_id, manual_block_id, occupied_range, reason
             ) VALUES ($1, $2, $3, $4, tstzrange($5::timestamptz, $6::timestamptz, '[)'), $7)`,
            [
              providerId,
              branchId,
              dto.capacityUnitId,
              blockId,
              dto.startsAtIso,
              dto.endsAtIso,
              dto.reason.trim(),
            ],
          );
        } catch (err) {
          if (isExclusionViolation(err)) {
            throw new ConflictException({
              code: 'INVENTORY_CONFLICT',
              message: 'Manual block overlaps an existing confirmed booking or block.',
            });
          }
          throw err;
        }
      }

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'MANUAL_BLOCK_CREATED',
          targetType: 'manual_blocks',
          targetId: blockId,
          correlationId: 'block',
          reason: dto.reason.trim(),
        },
        client,
      );

      return { id: blockId, blockRef };
    });
  }

  async releaseManualBlock(
    principal: AuthenticatedPrincipal,
    providerId: string,
    branchId: string,
    blockId: string,
  ) {
    const matchedRole = authorizeOrThrow(principal, 'MANUAL_BLOCK_MANAGE', {
      providerId,
      branchId,
    });

    return this.db.withTransaction(async (client) => {
      await this.acquireBranchLock(client, branchId);

      const blkRes = await client.query<{
        id: string;
        category_code: LaunchCategory;
        released_at: Date | null;
      }>(
        `SELECT id, category_code, released_at
         FROM bookkaro.manual_blocks
         WHERE id = $1 AND provider_id = $2 AND branch_id = $3
         FOR UPDATE`,
        [blockId, providerId, branchId],
      );

      if (blkRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Manual block not found.' });
      }
      const blk = blkRes.rows[0]!;
      // Idempotent release: retrying does not decrement counters twice
      if (blk.released_at) {
        return { ok: true, alreadyReleased: true };
      }

      await client.query(
        `UPDATE bookkaro.manual_blocks
         SET released_at = now(), released_by = $2, version = version + 1
         WHERE id = $1`,
        [blockId, principal.userId],
      );

      if (blk.category_code === 'HOTEL_STAY') {
        const allocs = await client.query<{
          room_type_id: string;
          stay_date: string;
          units: number;
        }>(
          `UPDATE bookkaro.hotel_nightly_allocations
           SET released_at = now()
           WHERE manual_block_id = $1 AND released_at IS NULL
           RETURNING room_type_id, to_char(stay_date, 'YYYY-MM-DD') AS stay_date, units`,
          [blockId],
        );
        for (const a of allocs.rows) {
          await client.query(
            `UPDATE bookkaro.hotel_nightly_inventory
             SET allocated_units = allocated_units - $3, version = version + 1, updated_at = now()
             WHERE room_type_id = $1 AND stay_date = $2::date`,
            [a.room_type_id, a.stay_date, a.units],
          );
        }
      } else {
        await client.query(
          `UPDATE bookkaro.resource_reservations
           SET released_at = now(), version = version + 1
           WHERE manual_block_id = $1 AND released_at IS NULL`,
          [blockId],
        );
      }

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'MANUAL_BLOCK_RELEASED',
          targetType: 'manual_blocks',
          targetId: blockId,
          correlationId: 'block-release',
        },
        client,
      );

      return { ok: true, alreadyReleased: false };
    });
  }
}
