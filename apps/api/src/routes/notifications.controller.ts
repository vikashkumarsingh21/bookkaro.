import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class NotificationsController {
  constructor(private readonly db: DatabaseService) {}

  @Get('notifications')
  async listNotifications(
    @Req() req: RequestWithPrincipal,
    @Query('limit') rawLimit?: string,
  ) {
    const principal = req.principal!;
    const limit = Math.min(Math.max(Number(rawLimit ?? '25') || 25, 1), 100);

    const res = await this.db.query(
      `SELECT id, source_event_id, aggregate_type, aggregate_id, category_code,
              title, safe_preview, locale, read_at, created_at
       FROM bookkaro.in_app_notifications
       WHERE recipient_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [principal.userId, limit],
    );

    return { notifications: res.rows };
  }

  @Get('notifications/unread-count')
  async getUnreadCount(@Req() req: RequestWithPrincipal) {
    const principal = req.principal!;
    const res = await this.db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM bookkaro.in_app_notifications
       WHERE recipient_id = $1 AND read_at IS NULL`,
      [principal.userId],
    );
    return { unreadCount: Number(res.rows[0]?.cnt ?? '0') };
  }

  @Post('notifications/:id/read')
  async markRead(@Req() req: RequestWithPrincipal, @Param('id') id: string) {
    const principal = req.principal!;
    const res = await this.db.query(
      `UPDATE bookkaro.in_app_notifications
       SET read_at = COALESCE(read_at, now())
       WHERE id = $1 AND recipient_id = $2
       RETURNING id, read_at`,
      [id, principal.userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Notification not found.' });
    }
    return { notification: res.rows[0] };
  }

  @Post('notifications/read-through')
  async markReadThrough(
    @Req() req: RequestWithPrincipal,
    @Body() body: { cutoffIso: string },
  ) {
    const principal = req.principal!;
    if (!body?.cutoffIso) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'cutoffIso timestamp is required.',
      });
    }

    const res = await this.db.query(
      `UPDATE bookkaro.in_app_notifications
       SET read_at = now()
       WHERE recipient_id = $1 AND read_at IS NULL AND created_at <= $2::timestamptz`,
      [principal.userId, body.cutoffIso],
    );

    return { markedCount: res.rowCount ?? 0 };
  }

  @Get('operations/notification-deliveries')
  async listOpsDeliveries(@Req() req: RequestWithPrincipal) {
    authorizeOrThrow(req.principal!, 'NOTIFICATIONS_OPS');

    const res = await this.db.query(
      `SELECT id, outbox_event_id, recipient_id, channel, template_version, locale,
              delivery_state, attempts, next_attempt_at, vendor_reference, error_class,
              correlation_id, updated_at
       FROM bookkaro.notification_deliveries
       WHERE delivery_state IN ('RETRYING', 'PERMANENTLY_FAILED', 'AMBIGUOUS_RESULT', 'BLOCKED_BY_CONFIG')
       ORDER BY updated_at DESC
       LIMIT 100`,
    );
    return { deliveries: res.rows };
  }

  @Post('operations/notification-deliveries/:id/retry')
  async retryDelivery(@Req() req: RequestWithPrincipal, @Param('id') id: string) {
    authorizeOrThrow(req.principal!, 'NOTIFICATIONS_OPS');

    const res = await this.db.query(
      `UPDATE bookkaro.notification_deliveries
       SET delivery_state = 'QUEUED', next_attempt_at = now(), updated_at = now()
       WHERE id = $1 AND delivery_state IN ('PERMANENTLY_FAILED', 'AMBIGUOUS_RESULT', 'RETRYING')
       RETURNING id, delivery_state`,
      [id],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Retryable delivery record not found.',
      });
    }
    return { delivery: res.rows[0] };
  }
}
