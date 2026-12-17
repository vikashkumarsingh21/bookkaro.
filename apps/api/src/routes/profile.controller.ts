import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { UpdateProfileDto } from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { RateLimitGuard } from '../auth/rate-limit.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class ProfileController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Get('me')
  async getMe(@Req() req: RequestWithPrincipal) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'PROFILE_READ_OWN', { targetUserId: principal.userId });

    const res = await this.db.query<{
      id: string;
      display_name: string;
      locale: string;
      contact_preferences: Record<string, unknown>;
      phone_e164: string | null;
      phone_verified_at: Date | null;
      status: string;
    }>(
      `SELECT id, display_name, locale, contact_preferences, phone_e164, phone_verified_at, status
       FROM bookkaro.profiles
       WHERE id = $1`,
      [principal.userId],
    );

    const profile = res.rows[0];
    return {
      profile: {
        id: principal.userId,
        displayName: profile?.display_name ?? '',
        locale: profile?.locale ?? 'en-IN',
        contactPreferences: profile?.contact_preferences ?? {
          marketingOptIn: false,
          transactionalSms: true,
        },
        phoneE164: profile?.phone_e164 ?? principal.phoneE164,
        phoneVerified: Boolean(profile?.phone_verified_at || principal.phoneVerified),
        status: profile?.status ?? principal.accountStatus,
      },
      aal: principal.aal,
      platformRoles: principal.platformRoles,
      memberships: principal.memberships,
    };
  }

  @Patch('me')
  async updateMe(@Req() req: RequestWithPrincipal, @Body() body: UpdateProfileDto) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'PROFILE_UPDATE_OWN', { targetUserId: principal.userId });

    // Strict allowlist: never accept role, status, or phone_verified_at from client
    if (body.locale !== undefined && body.locale !== 'en-IN' && body.locale !== 'hi-IN') {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'locale must be en-IN or hi-IN.',
      });
    }

    const displayName =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 120) : undefined;
    const contactPreferences =
      body.contactPreferences && typeof body.contactPreferences === 'object'
        ? {
            marketingOptIn: Boolean(body.contactPreferences.marketingOptIn),
            transactionalSms:
              body.contactPreferences.transactionalSms !== undefined
                ? Boolean(body.contactPreferences.transactionalSms)
                : true,
          }
        : undefined;

    const updated = await this.db.query<{
      id: string;
      display_name: string;
      locale: string;
      contact_preferences: Record<string, unknown>;
    }>(
      `UPDATE bookkaro.profiles
       SET
         display_name = COALESCE($2, display_name),
         locale = COALESCE($3, locale),
         contact_preferences = COALESCE($4::jsonb, contact_preferences),
         updated_at = now()
       WHERE id = $1
       RETURNING id, display_name, locale, contact_preferences`,
      [
        principal.userId,
        displayName ?? null,
        body.locale ?? null,
        contactPreferences ? JSON.stringify(contactPreferences) : null,
      ],
    );

    return { profile: updated.rows[0] };
  }

  @Post('auth/logout')
  @UseGuards(RateLimitGuard)
  async logout(
    @Req() req: RequestWithPrincipal,
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ) {
    const principal = req.principal!;
    await this.db.withTransaction(async (client) => {
      await client.query(
        `UPDATE bookkaro.profiles SET revoked_before = now(), updated_at = now() WHERE id = $1`,
        [principal.userId],
      );
      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: 'CUSTOMER',
          action: 'SESSION_REVOKED',
          targetType: 'profiles',
          targetId: principal.userId,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );
    });
    res.setHeader('Set-Cookie', 'bk_portal_token=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');

    return { ok: true, message: 'Server-side session revocation recorded.' };
  }
}
