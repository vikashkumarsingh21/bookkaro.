import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  GoneException,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { SignJWT } from 'jose';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { RateLimitGuard } from '../auth/rate-limit.guard.js';
import { AuditService } from '../audit/audit.service.js';
import { loadApiConfig } from '../config.js';
import { DatabaseService } from '../db/database.service.js';

interface HttpResponseLike {
  setHeader(name: string, value: string | string[]): void;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hexHash] = stored.split(':');
  if (!salt || !hexHash) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

const SUBSCRIPTION_TIERS: Record<'FREE_TRIAL' | 'BASIC_499' | 'BUSINESS_PRO_999', number> = {
  FREE_TRIAL: 0,
  BASIC_499: 49900,
  BUSINESS_PRO_999: 99900,
};

const CATEGORY_TO_STRATEGY: Record<'HOTELS' | 'RESTAURANTS' | 'SALON_SPA', string> = {
  HOTELS: 'HOTEL_STAY',
  RESTAURANTS: 'RESTAURANT_TABLE',
  SALON_SPA: 'SALON_APPOINTMENT',
};

@Controller()
export class PortalOnboardingController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Post('partner/apply')
  @UseGuards(RateLimitGuard)
  async applyPartner(
    @Body()
    body: {
      businessName: string;
      ownerName: string;
      phone: string;
      email: string;
      city?: string;
      category: 'HOTELS' | 'RESTAURANTS' | 'SALON_SPA';
      locality: string;
      fullAddress: string;
      gstNumber?: string;
      udyamNumber?: string;
      fssaiNumber?: string;
      password?: unknown;
    },
  ) {
    if (body?.password !== undefined) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Passwords are set only after approval via the 72-hour activation link.',
      });
    }
    if (
      !body?.businessName?.trim() ||
      !body?.ownerName?.trim() ||
      !body?.phone?.trim() ||
      !body?.email?.trim() ||
      !body?.locality?.trim() ||
      !body?.fullAddress?.trim()
    ) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Business name, owner name, phone, email, locality, and full address are required.',
      });
    }
    if (!['HOTELS', 'RESTAURANTS', 'SALON_SPA'].includes(body.category)) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Category must be HOTELS, RESTAURANTS, or SALON_SPA.',
      });
    }

    const digits = body.phone.replace(/[^0-9]/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^\d{10}$/.test(digits)) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Enter a valid 10-digit Indian mobile number.',
      });
    }
    const normalizedPhone = `+91${digits}`;
    const email = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Enter a valid email address.',
      });
    }

    const existing = await this.db.query<{ id: string }>(
      `SELECT id FROM bookkaro.provider_applications WHERE email = $1`,
      [email],
    );
    if (existing.rows.length > 0) {
      throw new ConflictException({
        code: 'STATE_CONFLICT',
        message: 'An application with this email already exists.',
      });
    }

    const appRef = `APP-${randomBytes(4).toString('hex').toUpperCase()}`;
    const res = await this.db.query(
      `INSERT INTO bookkaro.provider_applications (
         application_ref, business_name, owner_name, phone, email,
         city, category, locality, full_address, gst_number, udyam_number, fssai_number, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'PENDING_REVIEW')
       RETURNING id, application_ref, business_name, email, category, status, created_at`,
      [
        appRef,
        body.businessName.trim(),
        body.ownerName.trim(),
        normalizedPhone,
        email,
        body.city?.trim() || 'Patna',
        body.category,
        body.locality.trim(),
        body.fullAddress.trim(),
        body.gstNumber?.trim() || null,
        body.udyamNumber?.trim() || null,
        body.fssaiNumber?.trim() || null,
      ],
    );

    return { application: res.rows[0] };
  }

  @Get('admin/partner-applications')
  @Get('ops/partner-applications')
  @UseGuards(SupabaseAuthGuard)
  async listPartnerApplications(
    @Req() req: RequestWithPrincipal,
    @Query('status') status?: string,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'DOCUMENT_REVIEW');

    const res = await this.db.query(
      `SELECT pa.*,
              (
                SELECT expires_at
                FROM bookkaro.provider_activation_tokens pat
                WHERE pat.application_id = pa.id AND pat.consumed_at IS NULL
                ORDER BY pat.created_at DESC
                LIMIT 1
              ) AS pending_token_expires_at
       FROM bookkaro.provider_applications pa
       WHERE ($1::text IS NULL OR pa.status = $1)
       ORDER BY pa.created_at DESC
       LIMIT 100`,
      [status?.trim() || null],
    );
    return { applications: res.rows };
  }

  @Post('admin/partner-applications/:id/approve')
  @Post('ops/partner-applications/:id/approve')
  @UseGuards(SupabaseAuthGuard)
  async approvePartnerApplication(
    @Req() req: RequestWithPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      modelType: 'SUBSCRIPTION' | 'COMMISSION';
      subscriptionTier?: 'FREE_TRIAL' | 'BASIC_499' | 'BUSINESS_PRO_999';
      commissionRateBps?: number;
      onboardingFeeMinor?: number;
      onboardingFeeInr?: number;
    },
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_REVIEW');
    authorizeOrThrow(principal, 'COMMERCIAL_PLAN_MANAGE');

    if (body?.modelType !== 'SUBSCRIPTION' && body?.modelType !== 'COMMISSION') {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'modelType must be SUBSCRIPTION or COMMISSION.',
      });
    }

    const tier = body.subscriptionTier ?? 'BASIC_499';
    if (body.modelType === 'SUBSCRIPTION' && !(tier in SUBSCRIPTION_TIERS)) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'subscriptionTier must be FREE_TRIAL, BASIC_499, or BUSINESS_PRO_999.',
      });
    }

    const monthlyFeeMinor =
      body.modelType === 'SUBSCRIPTION' ? SUBSCRIPTION_TIERS[tier] : null;

    const onboardingFeeMinor =
      body.onboardingFeeMinor !== undefined
        ? Math.round(body.onboardingFeeMinor)
        : Math.max(0, Math.round((body.onboardingFeeInr ?? 0) * 100));
    if (!Number.isInteger(onboardingFeeMinor) || onboardingFeeMinor < 0) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'onboardingFeeMinor must be a non-negative integer in paise.',
      });
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const frontendUrl = (process.env.FRONTEND_URL ?? process.env.WEB_ORIGIN ?? '').replace(
      /\/+$/,
      '',
    );
    const activationUrl = `${frontendUrl}/activate?token=${encodeURIComponent(rawToken)}`;

    const result = await this.db.withTransaction(async (client) => {
      const appRes = await client.query<{
        id: string;
        application_ref: string;
        business_name: string;
        owner_name: string;
        phone: string;
        email: string;
        city: string;
        category: 'HOTELS' | 'RESTAURANTS' | 'SALON_SPA';
        locality: string;
        full_address: string;
        status: string;
      }>(
        `SELECT * FROM bookkaro.provider_applications WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (appRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Application not found.' });
      }
      const app = appRes.rows[0]!;
      if (app.status !== 'PENDING_REVIEW') {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: `Application is already ${app.status}.`,
        });
      }

      const defaultBps = app.category === 'RESTAURANTS' ? 500 : 1000;
      const commissionRateBps =
        body.modelType === 'COMMISSION'
          ? Math.round(body.commissionRateBps ?? defaultBps)
          : null;
      if (
        body.modelType === 'COMMISSION' &&
        (commissionRateBps === null || commissionRateBps <= 0 || commissionRateBps >= 10000)
      ) {
        throw new UnprocessableEntityException({
          code: 'VALIDATION_FAILED',
          message: 'commissionRateBps must be between 1 and 9999.',
        });
      }
      const rateFraction =
        commissionRateBps !== null ? Number((commissionRateBps / 10000).toFixed(4)) : null;

      const providerRef = `PRV-${randomBytes(4).toString('hex').toUpperCase()}`;
      const provRes = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.providers (
           provider_ref, legal_name, display_name, primary_category, status,
           verification_scope, created_by
         ) VALUES ($1, $2, $2, $3, 'APPROVED_AWAITING_ACTIVATION', $4::jsonb, $5)
         RETURNING id`,
        [
          providerRef,
          app.business_name,
          CATEGORY_TO_STRATEGY[app.category],
          JSON.stringify({ badgeLabel: 'Verified Partner', approvedBy: principal.userId }),
          principal.userId,
        ],
      );
      const providerId = provRes.rows[0]!.id;

      const brRes = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.branches (
           provider_id, branch_name, city, locality, address, timezone, public_contact_phone, status
         ) VALUES ($1, $2, $3, $4, $5::jsonb, 'Asia/Kolkata', $6, 'DRAFT')
         RETURNING id`,
        [
          providerId,
          `${app.business_name} (${app.locality})`,
          app.city,
          app.locality,
          JSON.stringify({ line1: app.full_address }),
          app.phone,
        ],
      );
      const branchId = brRes.rows[0]!.id;

      const planCode =
        body.modelType === 'SUBSCRIPTION'
          ? `SUB_${tier}_${Date.now()}`
          : `COMM_${String(commissionRateBps)}_${Date.now()}`;
      const planRes = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.commercial_plan_versions (
           plan_code, version, mode, currency, entitlements, calculation_rules, status, published_at
         ) VALUES ($1, 1, $2, 'INR', $3::jsonb, $4::jsonb, 'PUBLISHED', now())
         RETURNING id`,
        [
          planCode,
          body.modelType,
          JSON.stringify({ tier: body.modelType === 'SUBSCRIPTION' ? tier : 'COMMISSION' }),
          JSON.stringify({ onboardingFeeMinor }),
        ],
      );

      const agrRes = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.provider_agreements (
           provider_id, plan_version_id, effective_range, accepted_at,
           rate_fraction, subscription_minor, rules_snapshot, status,
           model_type, subscription_tier, monthly_fee_minor, commission_rate_bps,
           onboarding_fee_minor, grace_period_days, billing_status
         ) VALUES (
           $1, $2, tstzrange(now(), 'infinity', '[)'), now(),
           $3, $4, $5::jsonb, 'ACTIVE',
           $6, $7, $4, $8, $9, 7, 'ACTIVE'
         )
         RETURNING id`,
        [
          providerId,
          planRes.rows[0]!.id,
          rateFraction,
          monthlyFeeMinor,
          JSON.stringify({
            mode: body.modelType,
            modelType: body.modelType,
            tier: body.modelType === 'SUBSCRIPTION' ? tier : null,
            commissionRateBps,
            rateFraction: rateFraction !== null ? String(rateFraction) : null,
            onboardingFeeMinor,
            gracePeriodDays: 7,
          }),
          body.modelType,
          body.modelType === 'SUBSCRIPTION' ? tier : null,
          commissionRateBps,
          onboardingFeeMinor,
        ],
      );

      if (onboardingFeeMinor > 0) {
        const entryRef = `FLE-ONB-${randomBytes(4).toString('hex').toUpperCase()}`;
        await client.query(
          `INSERT INTO bookkaro.financial_line_entries (
             entry_ref, provider_id, currency, line_type, amount_minor,
             agreement_id, plan_version_id, source_operation_key, actor_id
           ) VALUES ($1, $2, 'INR', 'ONBOARDING_FEE', $3, $4, $5, $6, $7)`,
          [
            entryRef,
            providerId,
            onboardingFeeMinor,
            agrRes.rows[0]!.id,
            planRes.rows[0]!.id,
            `onboarding:${providerId}:${app.id}`,
            principal.userId,
          ],
        );
      }

      const tokenRes = await client.query<{ id: string; expires_at: Date }>(
        `INSERT INTO bookkaro.provider_activation_tokens (
           application_id, provider_id, email, token_sha256, expires_at
         ) VALUES ($1, $2, $3, $4, now() + interval '72 hours')
         RETURNING id, expires_at`,
        [app.id, providerId, app.email, tokenHash],
      );

      const updApp = await client.query(
        `UPDATE bookkaro.provider_applications
         SET status = 'APPROVED_AWAITING_ACTIVATION',
             provider_id = $2,
             branch_id = $3,
             reviewed_by = $4,
             reviewed_at = now()
         WHERE id = $1
         RETURNING *`,
        [app.id, providerId, branchId, principal.userId],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'PROVIDER', 1, 'PartnerActivationIssued', $2::jsonb)`,
        [
          providerId,
          JSON.stringify({
            providerId,
            email: app.email,
            activationUrl,
            expiresAt: tokenRes.rows[0]!.expires_at,
          }),
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'PARTNER_APPLICATION_APPROVED',
          targetType: 'provider_applications',
          targetId: app.id,
          correlationId: req.correlationId ?? 'unknown',
          redactedAfter: {
            modelType: body.modelType,
            subscriptionTier: body.modelType === 'SUBSCRIPTION' ? tier : null,
            monthlyFeeMinor,
            commissionRateBps,
            onboardingFeeMinor,
          },
        },
        client,
      );

      return {
        application: updApp.rows[0],
        expiresAt: tokenRes.rows[0]!.expires_at,
      };
    });

    return {
      ...result,
      rawToken,
      activationUrl,
    };
  }

  @Post('admin/partner-applications/:id/resend-activation')
  @Post('ops/partner-applications/:id/resend-activation')
  @UseGuards(SupabaseAuthGuard)
  async resendActivationLink(
    @Req() req: RequestWithPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_REVIEW');

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const frontendUrl = (process.env.FRONTEND_URL ?? process.env.WEB_ORIGIN ?? '').replace(
      /\/+$/,
      '',
    );
    const activationUrl = `${frontendUrl}/activate?token=${encodeURIComponent(rawToken)}`;

    const res = await this.db.withTransaction(async (client) => {
      const appRes = await client.query<{
        id: string;
        provider_id: string | null;
        email: string;
        status: string;
      }>(
        `SELECT id, provider_id, email, status FROM bookkaro.provider_applications WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (appRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Application not found.' });
      }
      const app = appRes.rows[0]!;
      if (app.status !== 'APPROVED_AWAITING_ACTIVATION' || !app.provider_id) {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: 'Application is not awaiting activation.',
        });
      }

      await client.query(
        `UPDATE bookkaro.provider_activation_tokens
         SET consumed_at = now()
         WHERE application_id = $1 AND consumed_at IS NULL`,
        [app.id],
      );

      const tok = await client.query<{ expires_at: Date }>(
        `INSERT INTO bookkaro.provider_activation_tokens (
           application_id, provider_id, email, token_sha256, expires_at
         ) VALUES ($1, $2, $3, $4, now() + interval '72 hours')
         RETURNING expires_at`,
        [app.id, app.provider_id, app.email, tokenHash],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'PROVIDER', 1, 'PartnerActivationIssued', $2::jsonb)`,
        [
          app.provider_id,
          JSON.stringify({
            providerId: app.provider_id,
            email: app.email,
            activationUrl,
            expiresAt: tok.rows[0]!.expires_at,
          }),
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId: app.provider_id,
          action: 'PARTNER_ACTIVATION_RESENT',
          targetType: 'provider_applications',
          targetId: app.id,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );

      return { expiresAt: tok.rows[0]!.expires_at };
    });

    return {
      ...res,
      rawToken,
      activationUrl,
    };
  }

  @Post('admin/partner-applications/:id/reject')
  @Post('ops/partner-applications/:id/reject')
  @UseGuards(SupabaseAuthGuard)
  async rejectPartnerApplication(
    @Req() req: RequestWithPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason: string },
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_REVIEW');
    if (!body?.reason?.trim()) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Rejection reason is required.',
      });
    }

    const res = await this.db.query(
      `UPDATE bookkaro.provider_applications
       SET status = 'REJECTED',
           rejection_reason = $2,
           reviewed_by = $3,
           reviewed_at = now()
       WHERE id = $1 AND status = 'PENDING_REVIEW'
       RETURNING *`,
      [id, body.reason.trim(), principal.userId],
    );
    if (res.rows.length === 0) {
      throw new ConflictException({
        code: 'STATE_CONFLICT',
        message: 'Application not found or already reviewed.',
      });
    }

    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      action: 'PARTNER_APPLICATION_REJECTED',
      targetType: 'provider_applications',
      targetId: id,
      correlationId: req.correlationId ?? 'unknown',
      reason: body.reason.trim(),
    });

    return { application: res.rows[0] };
  }

  @Get('auth/activate/validate')
  @UseGuards(RateLimitGuard)
  async validateActivationToken(@Query('token') rawToken?: string) {
    if (!rawToken?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Activation token is required.',
      });
    }
    const tokenHash = createHash('sha256').update(rawToken.trim()).digest('hex');
    const res = await this.db.query<{
      business_name: string;
      email: string;
      expires_at: Date;
      consumed_at: Date | null;
      expired: boolean;
      model_type: string | null;
      subscription_tier: string | null;
      monthly_fee_minor: string | null;
      commission_rate_bps: number | null;
      onboarding_fee_minor: string | null;
      grace_period_days: number | null;
    }>(
      `SELECT pa.business_name, pat.email, pat.expires_at, pat.consumed_at,
              (pat.expires_at <= now()) AS expired,
              ag.model_type, ag.subscription_tier, ag.monthly_fee_minor,
              ag.commission_rate_bps, ag.onboarding_fee_minor, ag.grace_period_days
       FROM bookkaro.provider_activation_tokens pat
       JOIN bookkaro.provider_applications pa ON pa.id = pat.application_id
       LEFT JOIN bookkaro.provider_agreements ag
         ON ag.provider_id = pat.provider_id AND ag.status = 'ACTIVE'
       WHERE pat.token_sha256 = $1
       ORDER BY ag.created_at DESC
       LIMIT 1`,
      [tokenHash],
    );
    if (res.rows.length === 0) {
      throw new GoneException({
        code: 'STATE_CONFLICT',
        message: 'Activation Link Expired or Invalid — Contact BOOKKARO Support.',
      });
    }
    const row = res.rows[0]!;
    if (row.consumed_at || row.expired) {
      throw new GoneException({
        code: 'STATE_CONFLICT',
        message: 'Activation Link Expired or Invalid — Contact BOOKKARO Support.',
      });
    }
    return {
      valid: true,
      businessName: row.business_name,
      email: row.email,
      commercialModel: {
        modelType: row.model_type,
        subscriptionTier: row.subscription_tier,
        monthlyFeeMinor: row.monthly_fee_minor ? Number(row.monthly_fee_minor) : null,
        commissionRateBps: row.commission_rate_bps,
        onboardingFeeMinor: row.onboarding_fee_minor ? Number(row.onboarding_fee_minor) : 0,
        gracePeriodDays: row.grace_period_days ?? 7,
      },
    };
  }

  @Post('auth/activate')
  @UseGuards(RateLimitGuard)
  async activateProviderAccount(
    @Body() body: { token: string; password: string; confirmPassword?: string },
  ) {
    if (!body?.token?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Token is required.' });
    }
    const pw = body.password ?? '';
    if (
      pw.length < 8 ||
      !/[A-Za-z]/.test(pw) ||
      !/[0-9]/.test(pw) ||
      (body.confirmPassword !== undefined && pw !== body.confirmPassword)
    ) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Password must be at least 8 characters with letters and numbers, and match confirmation.',
      });
    }

    const tokenHash = createHash('sha256').update(body.token.trim()).digest('hex');
    const passwordHash = hashPassword(pw);

    return this.db.withTransaction(async (client) => {
      const tokRes = await client.query<{
        id: string;
        application_id: string;
        provider_id: string;
        email: string;
        expires_at: Date;
        consumed_at: Date | null;
        owner_name: string;
        phone: string;
      }>(
        `SELECT pat.id, pat.application_id, pat.provider_id, pat.email, pat.expires_at,
                pat.consumed_at, pa.owner_name, pa.phone
         FROM bookkaro.provider_activation_tokens pat
         JOIN bookkaro.provider_applications pa ON pa.id = pat.application_id
         WHERE pat.token_sha256 = $1
         FOR UPDATE`,
        [tokenHash],
      );
      if (tokRes.rows.length === 0) {
        throw new GoneException({
          code: 'STATE_CONFLICT',
          message: 'Activation Link Expired or Invalid — Contact BOOKKARO Support.',
        });
      }
      const tok = tokRes.rows[0]!;
      if (tok.consumed_at || tok.expires_at.getTime() <= Date.now()) {
        throw new GoneException({
          code: 'STATE_CONFLICT',
          message: 'Activation Link Expired or Invalid — Contact BOOKKARO Support.',
        });
      }

      const existingCred = await client.query<{ user_id: string }>(
        `SELECT user_id FROM bookkaro.portal_credentials WHERE email = $1`,
        [tok.email.toLowerCase()],
      );
      const userId =
        existingCred.rows[0]?.user_id ??
        (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0]!.id;

      await client.query(
        `INSERT INTO bookkaro.profiles (id, display_name, phone_e164, phone_verified_at, status)
         VALUES ($1, $2, $3, now(), 'ACTIVE')
         ON CONFLICT (id) DO UPDATE
           SET display_name = EXCLUDED.display_name, status = 'ACTIVE', updated_at = now()`,
        [userId, tok.owner_name, tok.phone],
      );

      await client.query(
        `INSERT INTO bookkaro.portal_credentials (user_id, email, password_hash, status)
         VALUES ($1, $2, $3, 'ACTIVE')
         ON CONFLICT (email) DO UPDATE
           SET password_hash = EXCLUDED.password_hash, status = 'ACTIVE', updated_at = now()`,
        [userId, tok.email.toLowerCase(), passwordHash],
      );

      await client.query(
        `INSERT INTO bookkaro.provider_memberships (user_id, provider_id, branch_id, role, status)
         VALUES ($1, $2, NULL, 'PROVIDER_OWNER', 'ACTIVE')
         ON CONFLICT DO NOTHING`,
        [userId, tok.provider_id],
      );

      await client.query(
        `UPDATE bookkaro.providers
         SET status = 'ACTIVE', version = version + 1, updated_at = now()
         WHERE id = $1`,
        [tok.provider_id],
      );

      await client.query(
        `UPDATE bookkaro.provider_applications
         SET status = 'ACTIVATED'
         WHERE id = $1`,
        [tok.application_id],
      );

      await client.query(
        `UPDATE bookkaro.provider_activation_tokens
         SET consumed_at = now()
         WHERE id = $1`,
        [tok.id],
      );

      await this.audit.record(
        {
          actorId: userId,
          actorRole: 'PROVIDER_OWNER',
          providerId: tok.provider_id,
          action: 'PROVIDER_ACCOUNT_ACTIVATED',
          targetType: 'providers',
          targetId: tok.provider_id,
          correlationId: `activate-${tok.id}`,
        },
        client,
      );

      return { activated: true, email: tok.email };
    });
  }

  @Post('auth/portal-login')
  @UseGuards(RateLimitGuard)
  async portalLogin(
    @Body() body: { email: string; password: string },
    @Res({ passthrough: true }) res: HttpResponseLike,
  ) {
    if (!body?.email?.trim() || !body?.password) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'Email and password are required.',
      });
    }
    const email = body.email.trim().toLowerCase();

    const credRes = await this.db.query<{
      user_id: string;
      email: string;
      password_hash: string;
      cred_status: string;
      profile_status: string;
    }>(
      `SELECT pc.user_id, pc.email, pc.password_hash, pc.status AS cred_status, p.status AS profile_status
       FROM bookkaro.portal_credentials pc
       JOIN bookkaro.profiles p ON p.id = pc.user_id
       WHERE pc.email = $1`,
      [email],
    );

    if (
      credRes.rows.length === 0 ||
      !verifyPassword(body.password, credRes.rows[0]!.password_hash)
    ) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Invalid email or password.',
      });
    }

    const cred = credRes.rows[0]!;
    if (cred.profile_status !== 'ACTIVE' || cred.cred_status === 'SUSPENDED') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'This account is suspended. Contact BOOKKARO Support.',
      });
    }
    if (cred.cred_status === 'PENDING_ACTIVATION') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Account not yet activated. Use your 72-hour activation link.',
      });
    }
    if (cred.cred_status === 'REJECTED') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'This partner application was rejected.',
      });
    }

    const [rolesRes, memRes] = await Promise.all([
      this.db.query<{ role: string }>(
        `SELECT role FROM bookkaro.platform_roles WHERE user_id = $1 AND status = 'ACTIVE'`,
        [cred.user_id],
      ),
      this.db.query<{ role: string; provider_status: string }>(
        `SELECT pm.role, pr.status AS provider_status
         FROM bookkaro.provider_memberships pm
         JOIN bookkaro.providers pr ON pr.id = pm.provider_id
         WHERE pm.user_id = $1 AND pm.status = 'ACTIVE'`,
        [cred.user_id],
      ),
    ]);

    const platformRoles = rolesRes.rows.map((r) => r.role);
    const activeMemberships = memRes.rows;

    let redirectTo = '/bookings';
    let role = 'CUSTOMER';
    let aal: 'aal1' | 'aal2' = 'aal1';

    if (platformRoles.length > 0) {
      redirectTo = '/admin';
      role = platformRoles[0]!;
      aal = 'aal2';
    } else if (activeMemberships.length > 0) {
      const hasUsable = activeMemberships.some((m) =>
        ['ACTIVE', 'APPROVED', 'PUBLISHED', 'DRAFT', 'VERIFICATION_REVIEW'].includes(
          m.provider_status,
        ),
      );
      const allAwaiting = activeMemberships.every(
        (m) => m.provider_status === 'APPROVED_AWAITING_ACTIVATION',
      );
      const allRejected = activeMemberships.every((m) => m.provider_status === 'REJECTED');
      const allSuspended = activeMemberships.every((m) => m.provider_status === 'SUSPENDED');

      if (allAwaiting) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Provider account is awaiting activation via your 72-hour link.',
        });
      }
      if (allRejected) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Provider application was rejected.',
        });
      }
      if (allSuspended || !hasUsable) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Provider account is suspended. Contact BOOKKARO Support.',
        });
      }
      redirectTo = '/provider';
      role = activeMemberships[0]!.role;
    } else {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'No active Admin or Provider role is assigned to this account.',
      });
    }

    const config = loadApiConfig();
    const secret = config.supabaseJwtSecret;
    if (!secret) {
      throw new ForbiddenException({
        code: 'TEMPORARILY_UNAVAILABLE',
        message: 'Portal JWT signing secret is not configured.',
      });
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const jwt = await new SignJWT({ email: cred.email, aal })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(cred.user_id)
      .setIssuer(config.supabaseJwtIssuer ?? 'bookkaro-portal')
      .setAudience(config.supabaseJwtAudience ?? 'authenticated')
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 28800)
      .sign(new TextEncoder().encode(secret));

    const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `bk_portal_token=${encodeURIComponent(jwt)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=28800${secureFlag}`,
    );

    return {
      authenticated: true,
      accessToken: jwt,
      role,
      redirectTo,
      platformRoles,
      aal,
    };
  }
}
