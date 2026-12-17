import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  BookingDecisionCommandDto,
  CreateBookingCommandDto,
  CreateManualBlockDto,
} from '@bookkaro/contracts';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { RateLimitGuard } from '../auth/rate-limit.guard.js';
import { AvailabilityService } from '../booking/availability.service.js';
import { BookingEngineService } from '../booking/booking-engine.service.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
export class BookingController {
  constructor(
    private readonly availability: AvailabilityService,
    private readonly engine: BookingEngineService,
    private readonly db: DatabaseService,
  ) {}

  @Get('branches/:branchId/availability')
  async getAvailability(
    @Param('branchId') branchId: string,
    @Query('checkInDate') checkInDate?: string,
    @Query('checkOutDate') checkOutDate?: string,
    @Query('roomCount') roomCount?: string,
    @Query('date') date?: string,
    @Query('partySize') partySize?: string,
    @Query('serviceId') serviceId?: string,
  ) {
    return this.availability.getBranchAvailability({
      branchId,
      checkInDate,
      checkOutDate,
      roomCount: roomCount ? Number(roomCount) : undefined,
      date,
      partySize: partySize ? Number(partySize) : undefined,
      serviceId,
    });
  }

  @Post('bookings')
  @UseGuards(SupabaseAuthGuard, RateLimitGuard)
  async createBooking(
    @Req() req: RequestWithPrincipal,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateBookingCommandDto,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Idempotency-Key header is required.',
      });
    }
    return this.engine.createBookingRequest(req.principal!, idempotencyKey.trim(), body);
  }

  @Get('bookings')
  @UseGuards(SupabaseAuthGuard)
  async listBookings(
    @Req() req: RequestWithPrincipal,
    @Query('providerId') providerId?: string,
    @Query('branchId') branchId?: string,
  ) {
    const principal = req.principal!;
    if (providerId) {
      authorizeOrThrow(principal, 'BOOKING_READ', { providerId, branchId: branchId ?? null });
      const res = await this.db.query(
        `SELECT id, booking_ref, provider_id, branch_id, category_code, state,
                starts_at, ends_at, response_deadline, timezone_snapshot,
                price_snapshot, selection_json, version, created_at
         FROM bookkaro.bookings
         WHERE provider_id = $1 AND ($2::uuid IS NULL OR branch_id = $2)
         ORDER BY created_at DESC LIMIT 50`,
        [providerId, branchId ?? null],
      );
      return { bookings: res.rows };
    }

    const res = await this.db.query(
      `SELECT id, booking_ref, provider_id, branch_id, category_code, state,
              starts_at, ends_at, response_deadline, timezone_snapshot,
              price_snapshot, selection_json, version, created_at
       FROM bookkaro.bookings
       WHERE customer_id = $1
       ORDER BY created_at DESC LIMIT 50`,
      [principal.userId],
    );
    return { bookings: res.rows };
  }

  @Get('bookings/:bookingId')
  @UseGuards(SupabaseAuthGuard)
  async getBooking(@Req() req: RequestWithPrincipal, @Param('bookingId') bookingId: string) {
    const principal = req.principal!;
    const res = await this.db.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      branch_id: string;
      booking_ref: string;
      category_code: string;
      state: string;
      starts_at: Date;
      ends_at: Date;
      response_deadline: Date;
      timezone_snapshot: string;
      price_snapshot: unknown;
      policy_snapshot: unknown;
      selection_json: unknown;
      version: number;
    }>(
      `SELECT id, customer_id, provider_id, branch_id, booking_ref, category_code, state,
              starts_at, ends_at, response_deadline, timezone_snapshot,
              price_snapshot, policy_snapshot, selection_json, version
       FROM bookkaro.bookings
       WHERE id = $1`,
      [bookingId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
    }
    const row = res.rows[0]!;
    if (row.customer_id !== principal.userId) {
      authorizeOrThrow(principal, 'BOOKING_READ', {
        providerId: row.provider_id,
        branchId: row.branch_id,
      });
    }

    const eventsRes = await this.db.query(
      `SELECT id, aggregate_version, event_type, previous_state, new_state, reason, occurred_at
       FROM bookkaro.booking_events
       WHERE booking_id = $1
       ORDER BY aggregate_version ASC, occurred_at ASC`,
      [bookingId],
    );

    // Never expose agreement_snapshot to customer/public responses
    return {
      booking: {
        id: row.id,
        bookingRef: row.booking_ref,
        providerId: row.provider_id,
        branchId: row.branch_id,
        category: row.category_code,
        state: row.state,
        startsAtUtc: row.starts_at,
        endsAtUtc: row.ends_at,
        responseDeadlineUtc: row.response_deadline,
        branchTimezone: row.timezone_snapshot,
        priceSnapshot: row.price_snapshot,
        policySnapshot: row.policy_snapshot,
        selection: row.selection_json,
        version: row.version,
      },
      history: eventsRes.rows,
    };
  }

  @Post('bookings/:bookingId/accept')
  @UseGuards(SupabaseAuthGuard)
  async acceptBooking(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: BookingDecisionCommandDto,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Idempotency-Key header is required.',
      });
    }
    return this.engine.acceptBookingRequest(req.principal!, bookingId, idempotencyKey.trim(), body);
  }

  @Post('bookings/:bookingId/decline')
  @UseGuards(SupabaseAuthGuard)
  async declineBooking(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: BookingDecisionCommandDto,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Idempotency-Key header is required.',
      });
    }
    return this.engine.declineBookingRequest(req.principal!, bookingId, idempotencyKey.trim(), body);
  }

  @Post('providers/:providerId/branches/:branchId/blocks')
  @UseGuards(SupabaseAuthGuard)
  async createManualBlock(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateManualBlockDto,
  ) {
    return this.engine.createManualBlock(
      req.principal!,
      providerId,
      branchId,
      body,
      idempotencyKey?.trim(),
    );
  }

  @Get('providers/:providerId/branches/:branchId/blocks')
  @UseGuards(SupabaseAuthGuard)
  async listManualBlocks(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
  ) {
    authorizeOrThrow(req.principal!, 'MANUAL_BLOCK_MANAGE', { providerId, branchId });
    const res = await this.db.query(
      `SELECT id, block_ref, category_code, reason, released_at, created_at
       FROM bookkaro.manual_blocks
       WHERE provider_id = $1 AND branch_id = $2
       ORDER BY created_at DESC LIMIT 50`,
      [providerId, branchId],
    );
    return { blocks: res.rows };
  }

  @Post('providers/:providerId/branches/:branchId/blocks/:blockId/release')
  @UseGuards(SupabaseAuthGuard)
  async releaseManualBlock(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Param('blockId') blockId: string,
  ) {
    return this.engine.releaseManualBlock(req.principal!, providerId, branchId, blockId);
  }
}
