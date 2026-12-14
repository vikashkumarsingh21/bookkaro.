import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  ApplyAmendmentDto,
  ApproveAmendmentDto,
  CancelBookingDto,
  CompleteBookingDto,
  CreateSupportTicketDto,
  CreateTicketMessageDto,
  CustomerBillDecisionDto,
  NoShowBookingDto,
  ProposeAmendmentDto,
  RecordFulfilmentDto,
  ResolveSupportTicketDto,
  SubmitFinalBillDto,
} from '@bookkaro/contracts';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { LifecycleService } from '../booking/lifecycle.service.js';
import { TicketsService } from '../booking/tickets.service.js';
import { DatabaseService } from '../db/database.service.js';

function requireKey(key: string | undefined): string {
  if (!key?.trim()) {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: 'Idempotency-Key header is required.',
    });
  }
  return key.trim();
}

@Controller()
@UseGuards(SupabaseAuthGuard)
export class LifecycleController {
  constructor(
    private readonly lifecycle: LifecycleService,
    private readonly tickets: TicketsService,
    private readonly db: DatabaseService,
  ) {}

  @Post('bookings/:bookingId/cancel')
  cancelBooking(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: CancelBookingDto,
  ) {
    return this.lifecycle.cancelBooking(req.principal!, bookingId, requireKey(key), body);
  }

  @Post('bookings/:bookingId/amendments')
  proposeAmendment(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: ProposeAmendmentDto,
  ) {
    return this.lifecycle.proposeAmendment(req.principal!, bookingId, requireKey(key), body);
  }

  @Get('bookings/:bookingId/amendments')
  async listAmendments(@Req() req: RequestWithPrincipal, @Param('bookingId') bookingId: string) {
    const booking = (
      await this.db.query(
        'SELECT customer_id,provider_id,branch_id FROM bookkaro.bookings WHERE id=$1',
        [bookingId],
      )
    ).rows[0];
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.customer_id !== req.principal!.userId)
      authorizeOrThrow(req.principal!, 'BOOKING_READ', {
        providerId: booking.provider_id,
        branchId: booking.branch_id,
      });
    const res = await this.db.query(
      `SELECT id, amendment_version, base_booking_version, proposed_selection_json,
              revised_price_snapshot, quote_hash, status, expires_at, created_at
       FROM bookkaro.booking_amendments
       WHERE booking_id = $1
       ORDER BY created_at DESC`,
      [bookingId],
    );
    return { amendments: res.rows };
  }

  @Post('bookings/:bookingId/amendments/:amendmentId/approve')
  approveAmendment(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Param('amendmentId') amendmentId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: ApproveAmendmentDto,
  ) {
    return this.lifecycle.approveAmendment(
      req.principal!,
      bookingId,
      amendmentId,
      requireKey(key),
      body,
    );
  }

  @Post('bookings/:bookingId/reschedule')
  rescheduleBooking(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: ApplyAmendmentDto,
  ) {
    return this.lifecycle.applyAmendment(
      req.principal!,
      bookingId,
      requireKey(key),
      body.expectedVersion,
      body.amendmentId,
    );
  }

  @Post('bookings/:bookingId/fulfilment')
  recordFulfilment(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: RecordFulfilmentDto,
  ) {
    return this.lifecycle.recordFulfilmentEvent(req.principal!, bookingId, requireKey(key), body);
  }

  @Post('bookings/:bookingId/final-bill')
  submitFinalBill(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: SubmitFinalBillDto,
  ) {
    return this.lifecycle.submitFinalBill(req.principal!, bookingId, requireKey(key), body);
  }

  @Post('bookings/:bookingId/final-bill/customer-decision')
  customerBillDecision(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: CustomerBillDecisionDto,
  ) {
    return this.lifecycle.customerBillDecision(req.principal!, bookingId, requireKey(key), body);
  }

  @Post('bookings/:bookingId/complete')
  completeBooking(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: CompleteBookingDto,
  ) {
    return this.lifecycle.completeBooking(req.principal!, bookingId, requireKey(key), body);
  }

  @Post('bookings/:bookingId/no-show')
  recordNoShow(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: NoShowBookingDto,
  ) {
    return this.lifecycle.recordNoShow(req.principal!, bookingId, requireKey(key), body);
  }

  @Post('tickets')
  createTicket(@Req() req: RequestWithPrincipal, @Body() body: CreateSupportTicketDto) {
    return this.tickets.createTicket(req.principal!, body);
  }

  @Post('tickets/:ticketId/resolve')
  resolveTicket(
    @Req() req: RequestWithPrincipal,
    @Param('ticketId') ticketId: string,
    @Body() body: ResolveSupportTicketDto,
  ) {
    return this.tickets.resolveTicket(req.principal!, ticketId, body);
  }

  @Post('tickets/:ticketId/messages')
  addTicketMessage(
    @Req() req: RequestWithPrincipal,
    @Param('ticketId') ticketId: string,
    @Body() body: CreateTicketMessageDto,
  ) {
    return this.tickets.addTicketMessage(req.principal!, ticketId, body);
  }

  @Get('tickets/:ticketId/messages')
  listTicketMessages(@Req() req: RequestWithPrincipal, @Param('ticketId') ticketId: string) {
    return this.tickets.listTicketMessages(req.principal!, ticketId);
  }
}
