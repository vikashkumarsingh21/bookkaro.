import { validateResponsePolicy, type StoredResponsePolicy } from '../booking/response-policy.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  CreateCalendarRuleDto,
  CreateHotelRatePlanDto,
  CreateHotelRoomTypeDto,
  CreatePolicyVersionDto,
  CreateRestaurantSessionDto,
  CreateRestaurantTableDto,
  CreateSalonServiceDto,
  CreateSalonStaffDto,
  HotelPricingPreviewQuery,
  UpsertHotelNightlyStockDto,
} from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import {
  computeHotelPricingPreview,
  validateHotelRatePlanInput,
  validateHotelRoomTypeInput,
  validateRestaurantSessionInput,
  validateRestaurantTableInput,
  validateSalonServiceInput,
} from '../catalogue/catalogue-validators.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class CatalogueController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Post('providers/:providerId/branches/:branchId/response-policy')
  async configureResponsePolicy(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: { policy: StoredResponsePolicy; expectedVersion: number },
  ) {
    authorizeOrThrow(req.principal!, 'CATALOGUE_MANAGE', { providerId, branchId });
    try {
      validateResponsePolicy(body?.policy);
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : 'Invalid response policy.');
    }
    const result = await this.db.query(
      `UPDATE bookkaro.branches SET response_policy=$3::jsonb,
      schedule_version=schedule_version+1,updated_at=now()
      WHERE id=$1 AND provider_id=$2 AND schedule_version=$4 RETURNING schedule_version`,
      [branchId, providerId, JSON.stringify(body.policy), body.expectedVersion],
    );
    if (!result.rowCount) throw new ConflictException('Branch schedule version changed.');
    return result.rows[0];
  }

  @Post('providers/:providerId/policies')
  async createPolicyVersion(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() body: CreatePolicyVersionDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'CATALOGUE_MANAGE', {
      providerId,
      branchId: body.branchId ?? null,
    });

    if (!body?.termsJson?.cancellationSummary?.trim() || !body?.termsJson?.noShowSummary?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'cancellationSummary and noShowSummary are required.',
      });
    }

    const policy = await this.db.withTransaction(async (client) => {
      const nextVerRes = await client.query<{ next_ver: number }>(
        `SELECT COALESCE(MAX(version), 0) + 1 AS next_ver
         FROM bookkaro.policy_versions
         WHERE provider_id = $1 AND category_code = $2`,
        [providerId, body.categoryCode],
      );
      const version = nextVerRes.rows[0]!.next_ver;
      const status = body.publishImmediately ? 'PUBLISHED' : 'DRAFT';

      const ins = await client.query(
        `INSERT INTO bookkaro.policy_versions (
           provider_id, branch_id, category_code, version, terms_json, status, published_at
         ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, CASE WHEN $6 = 'PUBLISHED' THEN now() ELSE NULL END)
         RETURNING id, provider_id, branch_id, category_code, version, status, published_at`,
        [
          providerId,
          body.branchId ?? null,
          body.categoryCode,
          version,
          JSON.stringify(body.termsJson),
          status,
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'POLICY_VERSION_CREATED',
          targetType: 'policy_versions',
          targetId: (ins.rows[0] as { id: string }).id,
          correlationId: req.correlationId ?? 'unknown',
          redactedAfter: { version, status, categoryCode: body.categoryCode },
        },
        client,
      );

      return ins.rows[0];
    });

    return { policy };
  }

  @Post('providers/:providerId/branches/:branchId/hotel/room-types')
  async createHotelRoomType(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateHotelRoomTypeDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    try {
      validateHotelRoomTypeInput(body);
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid room type.',
      });
    }

    const res = await this.db.query(
      `INSERT INTO bookkaro.hotel_room_types (
         provider_id, branch_id, name, description, bed_config, amenities,
         max_adults, max_children, policy_version_id
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
       RETURNING id, provider_id, branch_id, name, max_adults, max_children, status, version`,
      [
        providerId,
        branchId,
        body.name.trim(),
        body.description?.trim() ?? '',
        body.bedConfig.trim(),
        JSON.stringify(body.amenities ?? []),
        body.maxAdults,
        body.maxChildren ?? 0,
        body.policyVersionId,
      ],
    );

    return { roomType: res.rows[0] };
  }

  @Post('providers/:providerId/branches/:branchId/hotel/room-types/:roomTypeId/rate-plans')
  async createHotelRatePlan(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Param('roomTypeId') roomTypeId: string,
    @Body() body: CreateHotelRatePlanDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    try {
      validateHotelRatePlanInput(body);
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid rate plan.',
      });
    }

    const ratePlan = await this.db.withTransaction(async (client) => {
      const nextVer = await client.query<{ next_ver: number }>(
        `SELECT COALESCE(MAX(version), 0) + 1 AS next_ver
         FROM bookkaro.hotel_rate_plan_versions
         WHERE room_type_id = $1`,
        [roomTypeId],
      );
      const version = nextVer.rows[0]!.next_ver;
      const status = body.publishImmediately ? 'PUBLISHED' : 'DRAFT';

      const ins = await client.query(
        `INSERT INTO bookkaro.hotel_rate_plan_versions (
           provider_id, branch_id, room_type_id, version, nightly_rate_minor,
           date_overrides, stay_restrictions, tax_disclosure_json,
           check_in_time, check_out_time, status, published_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11,
           CASE WHEN $11 = 'PUBLISHED' THEN now() ELSE NULL END
         )
         RETURNING id, room_type_id, version, nightly_rate_minor, status, published_at`,
        [
          providerId,
          branchId,
          roomTypeId,
          version,
          body.nightlyRateMinor,
          JSON.stringify(body.dateOverrides ?? {}),
          JSON.stringify(body.stayRestrictions ?? { minNights: 1, maxNights: 30 }),
          JSON.stringify(body.taxDisclosureJson),
          body.checkInTime,
          body.checkOutTime,
          status,
        ],
      );
      return ins.rows[0];
    });

    return { ratePlan };
  }

  @Put('providers/:providerId/branches/:branchId/hotel/room-types/:roomTypeId/stock')
  async upsertHotelStock(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Param('roomTypeId') roomTypeId: string,
    @Body() body: UpsertHotelNightlyStockDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    if (!Array.isArray(body.dates) || body.dates.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'dates array required.',
      });
    }
    if (!Number.isInteger(body.totalUnits) || body.totalUnits < 0) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'totalUnits must be a non-negative integer.',
      });
    }

    const sortedDates = [...new Set(body.dates)].sort();

    const updated = await this.db.withTransaction(async (client) => {
      // Lock affected existing date buckets in deterministic ascending date order
      const existingRes = await client.query<{
        stay_date: string;
        allocated_units: number;
        version: number;
      }>(
        `SELECT to_char(stay_date, 'YYYY-MM-DD') AS stay_date, allocated_units, version
         FROM bookkaro.hotel_nightly_inventory
         WHERE room_type_id = $1 AND provider_id = $2 AND branch_id = $3 AND stay_date = ANY($4::date[])
         ORDER BY stay_date ASC
         FOR UPDATE`,
        [roomTypeId, providerId, branchId, sortedDates],
      );

      const existingByDate = new Map(existingRes.rows.map((r) => [r.stay_date, r]));

      for (const stayDate of sortedDates) {
        const existing = existingByDate.get(stayDate);
        if (existing) {
          const expectedVer = body.expectedVersions?.[stayDate];
          if (expectedVer !== undefined && expectedVer !== existing.version) {
            throw new ConflictException({
              code: 'VERSION_CONFLICT',
              message: `Stale version for ${stayDate}: expected ${expectedVer}, current ${existing.version}.`,
            });
          }
          if (body.totalUnits < existing.allocated_units) {
            throw new ConflictException({
              code: 'STATE_CONFLICT',
              message: `Cannot reduce stock on ${stayDate} below committed allocated_units (${existing.allocated_units}).`,
            });
          }
        }
      }

      const rows = [];
      for (const stayDate of sortedDates) {
        const res = await client.query(
          `INSERT INTO bookkaro.hotel_nightly_inventory (
             provider_id, branch_id, room_type_id, stay_date, total_units, allocated_units, version
           ) VALUES ($1, $2, $3, $4::date, $5, 0, 1)
           ON CONFLICT (room_type_id, stay_date) DO UPDATE
           SET total_units = EXCLUDED.total_units,
               version = bookkaro.hotel_nightly_inventory.version + 1,
               updated_at = now()
           RETURNING to_char(stay_date, 'YYYY-MM-DD') AS stay_date, total_units, allocated_units, version`,
          [providerId, branchId, roomTypeId, stayDate, body.totalUnits],
        );
        rows.push(res.rows[0]);
      }

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'HOTEL_STOCK_UPDATED',
          targetType: 'hotel_nightly_inventory',
          targetId: roomTypeId,
          correlationId: req.correlationId ?? 'unknown',
          redactedAfter: { dates: sortedDates, totalUnits: body.totalUnits },
        },
        client,
      );

      return rows;
    });

    return { inventory: updated };
  }

  @Post('providers/:providerId/branches/:branchId/hotel/pricing-preview')
  async previewHotelPricing(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: HotelPricingPreviewQuery,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'BRANCH_READ', { providerId, branchId });

    const roomRes = await this.db.query<{ policy_version_id: string }>(
      `SELECT policy_version_id FROM bookkaro.hotel_room_types
       WHERE id = $1 AND provider_id = $2 AND branch_id = $3`,
      [body.roomTypeId, providerId, branchId],
    );
    const rateRes = await this.db.query<{
      id: string;
      nightly_rate_minor: string;
      date_overrides: Record<string, number>;
      tax_disclosure_json: { rateDisclosure?: string };
      status: string;
    }>(
      `SELECT id, nightly_rate_minor, date_overrides, tax_disclosure_json, status
       FROM bookkaro.hotel_rate_plan_versions
       WHERE room_type_id = $1 AND status = 'PUBLISHED'
       ORDER BY version DESC LIMIT 1`,
      [body.roomTypeId],
    );

    const rate = rateRes.rows[0];
    try {
      return computeHotelPricingPreview({
        roomTypeId: body.roomTypeId,
        checkInDate: body.checkInDate,
        checkOutDate: body.checkOutDate,
        roomCount: body.roomCount,
        policyVersionId: roomRes.rows[0]?.policy_version_id ?? null,
        ratePlan: rate
          ? {
              id: rate.id,
              nightlyRateMinor: Number(rate.nightly_rate_minor),
              dateOverrides: rate.date_overrides,
              taxDisclosure: rate.tax_disclosure_json?.rateDisclosure ?? null,
              status: rate.status,
            }
          : null,
      });
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid pricing preview parameters.',
      });
    }
  }

  @Post('providers/:providerId/branches/:branchId/restaurant/tables')
  async createRestaurantTable(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateRestaurantTableDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    try {
      validateRestaurantTableInput(body);
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid restaurant table.',
      });
    }

    const res = await this.db.query(
      `INSERT INTO bookkaro.restaurant_tables (
         provider_id, branch_id, table_code, label, seating_capacity, seating_zone
       ) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, provider_id, branch_id, table_code, label, seating_capacity, seating_zone, status, version`,
      [
        providerId,
        branchId,
        body.tableCode.trim(),
        body.label.trim(),
        body.seatingCapacity,
        body.seatingZone?.trim() || 'Main hall',
      ],
    );
    return { table: res.rows[0] };
  }

  @Put('providers/:providerId/branches/:branchId/restaurant/tables/:tableId')
  async updateRestaurantTable(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Param('tableId') tableId: string,
    @Body()
    body: {
      expectedVersion: number;
      label?: string;
      seatingCapacity?: number;
      seatingZone?: string;
      status?: 'ACTIVE' | 'INACTIVE';
    },
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    if (
      body.seatingCapacity !== undefined &&
      (!Number.isInteger(body.seatingCapacity) || body.seatingCapacity < 1)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'seatingCapacity must be a positive integer.',
      });
    }

    const updated = await this.db.withTransaction(async (client) => {
      const cur = await client.query<{
        id: string;
        label: string;
        seating_capacity: number;
        status: string;
        version: number;
      }>(
        `SELECT id, label, seating_capacity, status, version
         FROM bookkaro.restaurant_tables
         WHERE id = $1 AND provider_id = $2 AND branch_id = $3
         FOR UPDATE`,
        [tableId, providerId, branchId],
      );
      if (cur.rows.length === 0) {
        throw new ConflictException({ code: 'NOT_FOUND', message: 'Restaurant table not found.' });
      }
      const existing = cur.rows[0]!;
      if (existing.version !== body.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Restaurant table version mismatch.',
          currentVersion: existing.version,
        });
      }

      const nextCapacity = body.seatingCapacity ?? existing.seating_capacity;
      const nextStatus = body.status ?? existing.status;

      if (nextCapacity < existing.seating_capacity || nextStatus === 'INACTIVE') {
        const activeConflict = await client.query<{ booking_id: string }>(
          `SELECT rr.booking_id
           FROM bookkaro.resource_reservations rr
           JOIN bookkaro.capacity_units cu ON cu.id = rr.capacity_unit_id
           JOIN bookkaro.bookings b ON b.id = rr.booking_id
           WHERE cu.branch_id = $1
             AND cu.kind = 'TABLE'
             AND cu.label = $2
             AND rr.released_at IS NULL
             AND b.state = 'CONFIRMED'
             AND b.ends_at > now()
             AND (
               $3 = 'INACTIVE'
               OR COALESCE((b.selection_json->>'partySize')::int, 1) > $4
             )
           LIMIT 1`,
          [branchId, existing.label, nextStatus, nextCapacity],
        );
        if (activeConflict.rows.length > 0) {
          throw new ConflictException({
            code: 'STATE_CONFLICT',
            message: 'Cannot disable or shrink table while active confirmed parties depend on it.',
          });
        }
      }

      const res = await client.query(
        `UPDATE bookkaro.restaurant_tables
         SET label = COALESCE($4, label),
             seating_capacity = COALESCE($5, seating_capacity),
             seating_zone = COALESCE($6, seating_zone),
             status = COALESCE($7, status),
             version = version + 1,
             updated_at = now()
         WHERE id = $1 AND provider_id = $2 AND branch_id = $3
         RETURNING id, provider_id, branch_id, table_code, label, seating_capacity, seating_zone, status, version`,
        [
          tableId,
          providerId,
          branchId,
          body.label?.trim() || null,
          body.seatingCapacity ?? null,
          body.seatingZone?.trim() || null,
          body.status ?? null,
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'RESTAURANT_TABLE_UPDATED',
          targetType: 'restaurant_tables',
          targetId: tableId,
          correlationId: req.correlationId ?? 'unknown',
          redactedBefore: {
            seatingCapacity: existing.seating_capacity,
            status: existing.status,
          },
          redactedAfter: body,
        },
        client,
      );

      return res.rows[0];
    });

    return { table: updated };
  }

  @Post('providers/:providerId/branches/:branchId/restaurant/sessions')
  async createRestaurantSession(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateRestaurantSessionDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    try {
      validateRestaurantSessionInput(body);
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid restaurant session.',
      });
    }

    const session = await this.db.withTransaction(async (client) => {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.restaurant_session_rules (
           provider_id, branch_id, label, window_start, window_end, crosses_midnight,
           duration_minutes, turnover_minutes, min_party_size, max_party_size,
           reservation_charge_minor, min_spend_minor, policy_version_id
         ) VALUES ($1, $2, $3, $4::time, $5::time, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id, label, duration_minutes, turnover_minutes, min_party_size, max_party_size, status, version`,
        [
          providerId,
          branchId,
          body.label.trim(),
          body.windowStart,
          body.windowEnd,
          Boolean(body.crossesMidnight),
          body.durationMinutes,
          body.turnoverMinutes,
          body.minPartySize,
          body.maxPartySize,
          body.reservationChargeMinor ?? 0,
          body.minSpendMinor ?? null,
          body.policyVersionId,
        ],
      );

      for (const tableId of body.eligibleTableIds) {
        await client.query(
          `INSERT INTO bookkaro.restaurant_session_table_eligibility (
             session_rule_id, table_id, provider_id, branch_id, enabled
           ) VALUES ($1, $2, $3, $4, true)`,
          [ins.rows[0]!.id, tableId, providerId, branchId],
        );
      }

      return ins.rows[0];
    });

    return { session };
  }

  @Post('providers/:providerId/branches/:branchId/salon/services')
  async createSalonService(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateSalonServiceDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    try {
      validateSalonServiceInput(body);
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid salon service.',
      });
    }

    const res = await this.db.query(
      `INSERT INTO bookkaro.services (
         provider_id, branch_id, category_code, name, description,
         duration_minutes, buffer_before_minutes, buffer_after_minutes,
         price_minor, price_kind, policy_version_id
       ) VALUES ($1, $2, 'SALON_APPOINTMENT', $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, price_minor, price_kind, status, version`,
      [
        providerId,
        branchId,
        body.name.trim(),
        body.description?.trim() ?? '',
        body.durationMinutes,
        body.bufferBeforeMinutes ?? 0,
        body.bufferAfterMinutes ?? 0,
        body.priceMinor,
        body.priceKind,
        body.policyVersionId,
      ],
    );
    return { service: res.rows[0] };
  }

  @Post('providers/:providerId/branches/:branchId/salon/staff')
  async createSalonStaff(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateSalonStaffDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    if (!body?.label?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'label is required.' });
    }

    const res = await this.db.query(
      `INSERT INTO bookkaro.capacity_units (provider_id, branch_id, kind, label, public_bio)
       VALUES ($1, $2, 'STAFF', $3, $4)
       RETURNING id, provider_id, branch_id, kind, label, status, schedule_version`,
      [providerId, branchId, body.label.trim(), body.publicBio?.trim() ?? ''],
    );
    return { staff: res.rows[0] };
  }

  @Post('providers/:providerId/branches/:branchId/salon/services/:serviceId/eligibility')
  async assignSalonStaffEligibility(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: { capacityUnitId: string; enabled?: boolean },
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    await this.db.query(
      `INSERT INTO bookkaro.service_unit_eligibility (
         service_id, capacity_unit_id, provider_id, branch_id, enabled
       ) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (service_id, capacity_unit_id) DO UPDATE SET enabled = EXCLUDED.enabled`,
      [serviceId, body.capacityUnitId, providerId, branchId, body.enabled ?? true],
    );

    return { ok: true };
  }

  @Post('providers/:providerId/branches/:branchId/salon/calendar-rules')
  async createCalendarRule(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateCalendarRuleDto,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'CATALOGUE_MANAGE', { providerId, branchId });

    if (
      !body?.ruleKind ||
      Boolean(body.localStart) !== Boolean(body.localEnd) ||
      (body.ruleKind === 'WEEKLY_SHIFT' && !body.localStart)
    )
      throw new BadRequestException('Enter valid calendar hours.');
    const res = await this.db.withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [branchId]);
      return client.query(
        `INSERT INTO bookkaro.calendar_rules (
         provider_id, branch_id, capacity_unit_id, rule_kind,
         weekly_local_rule, exception_date, local_start, local_end, note
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::date, $7::time, $8::time, $9)
       RETURNING id, rule_kind, exception_date, local_start, local_end, version`,
        [
          providerId,
          branchId,
          body.capacityUnitId ?? null,
          body.ruleKind,
          body.weeklyLocalRule ? JSON.stringify(body.weeklyLocalRule) : null,
          body.exceptionDate ?? null,
          body.localStart ?? null,
          body.localEnd ?? null,
          body.note?.trim() ?? '',
        ],
      );
    });
    return { calendarRule: res.rows[0] };
  }
}
