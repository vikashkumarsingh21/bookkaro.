import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Req,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import type {
  AppealReviewDto,
  CreateReviewDto,
  ModerateReviewDto,
  ReplyReviewDto,
  ReportReviewDto,
} from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';
import { escapeTemplateText } from '../notifications/templates.js';

@Controller()
export class ReviewsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Get('public/providers/:providerId/reviews')
  async listPublicReviews(@Param('providerId') providerId: string) {
    const [reviewsRes, aggRes] = await Promise.all([
      this.db.query(
        `SELECT review_id, provider_id, branch_id, rating, review_text, author_alias,
                provider_reply, provider_reply_at, created_at
         FROM bookkaro_public.published_reviews
         WHERE provider_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [providerId],
      ),
      this.db.query<{ cnt: string; avg_rating: string | null }>(
        `SELECT COUNT(*)::text AS cnt, ROUND(AVG(rating)::numeric, 2)::text AS avg_rating
         FROM bookkaro_public.published_reviews
         WHERE provider_id = $1`,
        [providerId],
      ),
    ]);

    const count = Number(aggRes.rows[0]?.cnt ?? '0');
    return {
      providerId,
      reviewCount: count,
      averageRating: count > 0 && aggRes.rows[0]?.avg_rating ? Number(aggRes.rows[0].avg_rating) : null,
      emptyLabel: count === 0 ? 'No reviews yet' : null,
      reviews: reviewsRes.rows,
    };
  }

  @Post('bookings/:bookingId/reviews')
  @UseGuards(SupabaseAuthGuard)
  async createReview(
    @Req() req: RequestWithPrincipal,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateReviewDto,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Idempotency-Key header is required.',
      });
    }
    if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'rating must be an integer between 1 and 5.',
      });
    }
    if (!body.reviewText?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'reviewText is required.',
      });
    }

    const principal = req.principal!;
    const safeText = escapeTemplateText(body.reviewText.trim().slice(0, 1000));
    const safeAlias = escapeTemplateText((body.authorAlias?.trim() || 'Verified customer').slice(0, 60));

    return this.db.withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        customer_id: string;
        provider_id: string;
        branch_id: string;
        state: string;
      }>(
        `SELECT id, customer_id, provider_id, branch_id, state
         FROM bookkaro.bookings WHERE id = $1`,
        [bookingId],
      );
      if (bRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Booking not found.' });
      }
      const booking = bRes.rows[0]!;
      if (booking.customer_id !== principal.userId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Only the owning customer can review this booking.',
        });
      }
      if (booking.state !== 'COMPLETED') {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: 'Only COMPLETED bookings are eligible for verified reviews.',
        });
      }

      try {
        const ins = await client.query(
          `INSERT INTO bookkaro.reviews (
             booking_id, customer_id, provider_id, branch_id, rating, review_text, author_alias
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, booking_id, rating, review_text, author_alias, moderation_state, created_at`,
          [booking.id, principal.userId, booking.provider_id, booking.branch_id, body.rating, safeText, safeAlias],
        );
        return { review: ins.rows[0] };
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new ConflictException({
            code: 'STATE_CONFLICT',
            message: 'A review already exists for this completed booking.',
          });
        }
        throw err;
      }
    });
  }

  @Post('reviews/:reviewId/reply')
  @UseGuards(SupabaseAuthGuard)
  async replyToReview(
    @Req() req: RequestWithPrincipal,
    @Param('reviewId') reviewId: string,
    @Body() body: ReplyReviewDto,
  ) {
    if (!body?.replyText?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'replyText required.' });
    }

    const rRes = await this.db.query<{ provider_id: string; branch_id: string; provider_reply_version: number }>(
      `SELECT provider_id, branch_id, provider_reply_version FROM bookkaro.reviews WHERE id = $1`,
      [reviewId],
    );
    if (rRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Review not found.' });
    }
    const rev = rRes.rows[0]!;

    authorizeOrThrow(req.principal!, 'BOOKING_DECIDE', {
      providerId: rev.provider_id,
      branchId: rev.branch_id,
    });

    const safeReply = escapeTemplateText(body.replyText.trim().slice(0, 1000));
    const upd = await this.db.query(
      `UPDATE bookkaro.reviews
       SET provider_reply = $2,
           provider_reply_at = now(),
           provider_reply_version = provider_reply_version + 1,
           updated_at = now()
       WHERE id = $1 AND provider_reply_version = $3
       RETURNING id, provider_reply, provider_reply_at, provider_reply_version`,
      [reviewId, safeReply, body.expectedReplyVersion],
    );

    if (upd.rows.length === 0) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'Review reply version mismatch.',
      });
    }
    return { review: upd.rows[0] };
  }

  @Post('reviews/:reviewId/report')
  @UseGuards(SupabaseAuthGuard)
  async reportReview(
    @Req() req: RequestWithPrincipal,
    @Param('reviewId') reviewId: string,
    @Body() body: ReportReviewDto,
  ) {
    if (!body?.reason?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'reason is required.' });
    }
    const principal = req.principal!;

    // Reporting alone never hides or deletes content
    const res = await this.db.query(
      `INSERT INTO bookkaro.review_reports (review_id, reporter_id, reason)
       VALUES ($1, $2, $3)
       ON CONFLICT (review_id, reporter_id) DO NOTHING
       RETURNING id, status`,
      [reviewId, principal.userId, body.reason.trim().slice(0, 500)],
    );
    return { report: res.rows[0] ?? { status: 'OPEN', alreadyReported: true } };
  }

  @Post('reviews/:reviewId/moderate')
  @UseGuards(SupabaseAuthGuard)
  async moderateReview(
    @Req() req: RequestWithPrincipal,
    @Param('reviewId') reviewId: string,
    @Body() body: ModerateReviewDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'REVIEW_MODERATE');
    if (!body?.reason?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'reason is required.' });
    }

    return this.db.withTransaction(async (client) => {
      const cur = await client.query<{
        id: string;
        provider_id: string;
        moderation_state: string;
        version: number;
      }>(`SELECT id, provider_id, moderation_state, version FROM bookkaro.reviews WHERE id = $1 FOR UPDATE`, [
        reviewId,
      ]);
      if (cur.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Review not found.' });
      }
      const row = cur.rows[0]!;
      if (row.version !== body.expectedVersion) {
        throw new ConflictException({ code: 'VERSION_CONFLICT', message: 'Review version mismatch.' });
      }

      const nextState = body.action === 'HIDE' ? 'HIDDEN' : 'PUBLISHED';
      const nextVer = row.version + 1;

      await client.query(
        `UPDATE bookkaro.reviews SET moderation_state = $2, version = $3, updated_at = now() WHERE id = $1`,
        [row.id, nextState, nextVer],
      );

      await client.query(
        `INSERT INTO bookkaro.review_moderation_events (
           review_id, actor_id, actor_role, action, reason, previous_state, new_state
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          row.id,
          principal.userId,
          matchedRole,
          body.action,
          body.reason.trim(),
          row.moderation_state,
          nextState,
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId: row.provider_id,
          action: `REVIEW_${body.action}`,
          targetType: 'reviews',
          targetId: row.id,
          correlationId: req.correlationId ?? 'mod',
          reason: body.reason.trim(),
        },
        client,
      );

      return { id: row.id, moderationState: nextState, version: nextVer };
    });
  }

  @Post('reviews/:reviewId/appeal')
  @UseGuards(SupabaseAuthGuard)
  async appealReview(
    @Req() req: RequestWithPrincipal,
    @Param('reviewId') reviewId: string,
    @Body() body: AppealReviewDto,
  ) {
    if (!body?.reason?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'reason is required.' });
    }
    const principal = req.principal!;

    const cur = await this.db.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      branch_id: string;
      moderation_state: string;
      version: number;
    }>(`SELECT id, customer_id, provider_id, branch_id, moderation_state, version FROM bookkaro.reviews WHERE id = $1`, [
      reviewId,
    ]);
    if (cur.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Review not found.' });
    }
    const row = cur.rows[0]!;
    if (row.customer_id !== principal.userId) {
      authorizeOrThrow(principal, 'BOOKING_READ', {
        providerId: row.provider_id,
        branchId: row.branch_id,
      });
    }

    await this.db.query(
      `INSERT INTO bookkaro.review_moderation_events (
         review_id, actor_id, actor_role, action, reason, previous_state, new_state
       ) VALUES ($1, $2, 'APPELLANT', 'APPEAL_SUBMITTED', $3, $4, 'APPEALED')`,
      [row.id, principal.userId, body.reason.trim(), row.moderation_state],
    );

    return { ok: true, reviewId: row.id };
  }
}
