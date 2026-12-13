import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AuthenticatedPrincipal,
  CreateSupportTicketDto,
  CreateTicketMessageDto,
  ResolveSupportTicketDto,
  SupportMessageAudience,
} from '@bookkaro/contracts';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Injectable()
export class TicketsService {
  constructor(private readonly db: DatabaseService) {}

  async createTicket(principal: AuthenticatedPrincipal, dto: CreateSupportTicketDto) {
    if (!dto.bookingId || !dto.notes?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'bookingId and notes are required.',
      });
    }

    const bRes = await this.db.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      branch_id: string;
    }>(`SELECT id, customer_id, provider_id, branch_id FROM bookkaro.bookings WHERE id = $1`, [
      dto.bookingId,
    ]);
    if (bRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
    }
    const booking = bRes.rows[0]!;

    const isCustomer = booking.customer_id === principal.userId;
    const actorRole = isCustomer
      ? 'CUSTOMER'
      : authorizeOrThrow(principal, 'BOOKING_READ', {
          providerId: booking.provider_id,
          branchId: booking.branch_id,
        });

    const ticketRef = `TKT-${randomBytes(4).toString('hex').toUpperCase()}`;

    return this.db.withTransaction(async (client) => {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.support_tickets (
           ticket_ref, booking_id, provider_id, branch_id, requester_id, issue_type, evidence_refs
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         RETURNING id, ticket_ref, status, version, created_at`,
        [
          ticketRef,
          booking.id,
          booking.provider_id,
          booking.branch_id,
          principal.userId,
          dto.issueType,
          JSON.stringify(dto.evidenceRefs ?? []),
        ],
      );
      const ticketId = ins.rows[0]!.id;

      await client.query(
        `INSERT INTO bookkaro.support_ticket_events (
           ticket_id, actor_id, actor_role, previous_status, new_status, notes
         ) VALUES ($1, $2, $3, NULL, 'OPEN', $4)`,
        [ticketId, principal.userId, actorRole, dto.notes.trim()],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'SUPPORT_TICKET', 1, 'SupportTicketOpened', $2::jsonb)`,
        [ticketId, JSON.stringify({ ticketId, ticketRef, bookingId: booking.id, issueType: dto.issueType })],
      );

      return ins.rows[0];
    });
  }

  async resolveTicket(
    principal: AuthenticatedPrincipal,
    ticketId: string,
    dto: ResolveSupportTicketDto,
  ) {
    const matchedRole = authorizeOrThrow(principal, 'TICKET_REVIEW');
    if (!dto.resolutionCode?.trim() || !dto.resolutionNotes?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'resolutionCode and resolutionNotes are required.',
      });
    }

    return this.db.withTransaction(async (client) => {
      const cur = await client.query<{ status: string; version: number }>(
        `SELECT status, version FROM bookkaro.support_tickets WHERE id = $1 FOR UPDATE`,
        [ticketId],
      );
      if (cur.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket not found.' });
      }
      if (cur.rows[0]!.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Ticket version mismatch.',
        });
      }

      const upd = await client.query(
        `UPDATE bookkaro.support_tickets
         SET status = 'RESOLVED',
             resolution_code = $2,
             resolution_notes = $3,
             assigned_to = $4,
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING id, ticket_ref, status, resolution_code, version`,
        [ticketId, dto.resolutionCode.trim(), dto.resolutionNotes.trim(), principal.userId],
      );

      await client.query(
        `INSERT INTO bookkaro.support_ticket_events (
           ticket_id, actor_id, actor_role, previous_status, new_status, notes
         ) VALUES ($1, $2, $3, $4, 'RESOLVED', $5)`,
        [ticketId, principal.userId, matchedRole, cur.rows[0]!.status, dto.resolutionNotes.trim()],
      );

      return upd.rows[0];
    });
  }

  async addTicketMessage(
    principal: AuthenticatedPrincipal,
    ticketId: string,
    dto: CreateTicketMessageDto,
  ) {
    if (!dto?.body?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'body is required.' });
    }

    const tRes = await this.db.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      branch_id: string;
    }>(
      `SELECT t.id, b.customer_id, t.provider_id, t.branch_id
       FROM bookkaro.support_tickets t
       JOIN bookkaro.bookings b ON b.id = t.booking_id
       WHERE t.id = $1`,
      [ticketId],
    );
    if (tRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket not found.' });
    }
    const t = tRes.rows[0]!;

    const isCustomer = t.customer_id === principal.userId;
    const isSupport = principal.platformRoles.some((r) =>
      ['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'SUPER_ADMIN'].includes(r),
    );

    let senderRole = 'CUSTOMER';
    if (isSupport) {
      senderRole = authorizeOrThrow(principal, 'SUPPORT_INTERNAL_NOTE');
    } else if (isCustomer) {
      if (dto.audience !== 'CUSTOMER_AND_SUPPORT') {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Customers can only post to CUSTOMER_AND_SUPPORT audience.',
        });
      }
    } else {
      senderRole = authorizeOrThrow(principal, 'BOOKING_READ', {
        providerId: t.provider_id,
        branchId: t.branch_id,
      });
      if (dto.audience !== 'PROVIDER_AND_SUPPORT') {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Providers can only post to PROVIDER_AND_SUPPORT audience.',
        });
      }
    }

    const ins = await this.db.query(
      `INSERT INTO bookkaro.support_ticket_messages (
         ticket_id, sender_id, sender_role, audience, body, attachment_object_key
       ) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, audience, created_at`,
      [
        ticketId,
        principal.userId,
        senderRole,
        dto.audience,
        dto.body.trim(),
        dto.attachmentObjectKey ?? null,
      ],
    );
    return { message: ins.rows[0] };
  }

  async listTicketMessages(principal: AuthenticatedPrincipal, ticketId: string) {
    const tRes = await this.db.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      branch_id: string;
    }>(
      `SELECT t.id, b.customer_id, t.provider_id, t.branch_id
       FROM bookkaro.support_tickets t
       JOIN bookkaro.bookings b ON b.id = t.booking_id
       WHERE t.id = $1`,
      [ticketId],
    );
    if (tRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ticket not found.' });
    }
    const t = tRes.rows[0]!;

    const isSupport = principal.platformRoles.some((r) =>
      ['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'SUPER_ADMIN'].includes(r),
    );
    let allowedAudiences: SupportMessageAudience[];

    if (isSupport) {
      authorizeOrThrow(principal, 'TICKET_REVIEW');
      allowedAudiences = [
        'CUSTOMER_AND_SUPPORT',
        'PROVIDER_AND_SUPPORT',
        'SHARED_ALL_PARTIES',
        'INTERNAL_SUPPORT_ONLY',
      ];
    } else if (t.customer_id === principal.userId) {
      allowedAudiences = ['CUSTOMER_AND_SUPPORT', 'SHARED_ALL_PARTIES'];
    } else {
      authorizeOrThrow(principal, 'BOOKING_READ', {
        providerId: t.provider_id,
        branchId: t.branch_id,
      });
      allowedAudiences = ['PROVIDER_AND_SUPPORT', 'SHARED_ALL_PARTIES'];
    }

    const res = await this.db.query(
      `SELECT id, sender_role, audience, body, attachment_object_key, created_at
       FROM bookkaro.support_ticket_messages
       WHERE ticket_id = $1 AND audience = ANY($2::text[])
       ORDER BY created_at ASC`,
      [ticketId, allowedAudiences],
    );
    return { messages: res.rows };
  }
}
