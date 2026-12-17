import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  AcceptInvitationDto,
  CreateBranchDto,
  CreateInvitationDto,
  CreateProviderDraftDto,
  UpdateProviderDto,
} from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';
import { OffboardingPrivacyService } from '../ops/offboarding-privacy.service.js';

const VALID_CATEGORIES = new Set(['HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT']);

@Controller()
@UseGuards(SupabaseAuthGuard)
export class ProviderController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly offboardingPrivacy: OffboardingPrivacyService,
  ) {}

  @Post('providers/draft')
  async createProviderDraft(
    @Req() req: RequestWithPrincipal,
    @Body() body: CreateProviderDraftDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'PROVIDER_DRAFT_CREATE');

    if (
      !body?.legalName?.trim() ||
      !body?.displayName?.trim() ||
      !VALID_CATEGORIES.has(body.primaryCategory)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'legalName, displayName, and valid launch primaryCategory are required.',
      });
    }

    const providerRef = `PRV-${randomBytes(4).toString('hex').toUpperCase()}`;

    const created = await this.db.withTransaction(async (client) => {
      const provRes = await client.query<{
        id: string;
        provider_ref: string;
        legal_name: string;
        display_name: string;
        primary_category: string;
        status: string;
        version: number;
      }>(
        `INSERT INTO bookkaro.providers (
           provider_ref, legal_name, display_name, primary_category, status, created_by
         ) VALUES ($1, $2, $3, $4, 'DRAFT', $5)
         RETURNING id, provider_ref, legal_name, display_name, primary_category, status, version`,
        [
          providerRef,
          body.legalName.trim(),
          body.displayName.trim(),
          body.primaryCategory,
          principal.userId,
        ],
      );
      const provider = provRes.rows[0]!;

      await client.query(
        `INSERT INTO bookkaro.provider_memberships (
           user_id, provider_id, branch_id, role, status, created_by
         ) VALUES ($1, $2, NULL, 'PROVIDER_OWNER', 'ACTIVE', $1)`,
        [principal.userId, provider.id],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId: provider.id,
          action: 'PROVIDER_DRAFT_CREATED',
          targetType: 'providers',
          targetId: provider.id,
          correlationId: req.correlationId ?? 'unknown',
          redactedAfter: {
            providerRef: provider.provider_ref,
            primaryCategory: provider.primary_category,
            status: 'DRAFT',
          },
        },
        client,
      );

      return provider;
    });

    return { provider: created };
  }

  @Get('providers/:providerId')
  async getProvider(@Req() req: RequestWithPrincipal, @Param('providerId') providerId: string) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'PROVIDER_READ', { providerId });

    const res = await this.db.query(
      `SELECT id, provider_ref, legal_name, display_name, primary_category, status, verification_scope, version, created_at
       FROM bookkaro.providers
       WHERE id = $1`,
      [providerId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
    }
    return { provider: res.rows[0] };
  }

  @Patch('providers/:providerId')
  async updateProvider(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() body: UpdateProviderDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'PROVIDER_UPDATE', { providerId });

    if (!body?.displayName?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'displayName is required.',
      });
    }

    // Allowlisted field update only; status/verification_scope cannot be altered here.
    const res = await this.db.query(
      `UPDATE bookkaro.providers
       SET display_name = $2, version = version + 1, updated_at = now()
       WHERE id = $1
       RETURNING id, provider_ref, display_name, status, version`,
      [providerId, body.displayName.trim()],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
    }

    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      providerId,
      action: 'PROVIDER_UPDATED',
      targetType: 'providers',
      targetId: providerId,
      correlationId: req.correlationId ?? 'unknown',
      redactedAfter: { displayName: body.displayName.trim() },
    });

    return { provider: res.rows[0] };
  }

  @Post('providers/:providerId/branches')
  async createBranch(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() body: CreateBranchDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'BRANCH_CREATE', { providerId });

    if (!body?.branchName?.trim() || !body?.locality?.trim() || !body?.address?.line1?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'branchName, locality, and address.line1 are required.',
      });
    }

    const hasCoords =
      typeof body.latitude === 'number' && typeof body.longitude === 'number';

    const res = await this.db.query(
      `INSERT INTO bookkaro.branches (
         provider_id, branch_name, city, locality, address, location, timezone, public_contact_phone, status
       ) VALUES (
         $1, $2, $3, $4, $5::jsonb,
         CASE WHEN $6::double precision IS NOT NULL AND $7::double precision IS NOT NULL
           THEN ST_SetSRID(ST_MakePoint($7, $6), 4326)::geography
           ELSE NULL
         END,
         $8, $9, 'DRAFT'
       )
       RETURNING id, provider_id, branch_name, city, locality, timezone, status`,
      [
        providerId,
        body.branchName.trim(),
        body.city?.trim() || 'Patna, Bihar',
        body.locality.trim(),
        JSON.stringify(body.address),
        hasCoords ? body.latitude : null,
        hasCoords ? body.longitude : null,
        body.timezone?.trim() || 'Asia/Kolkata',
        body.publicContactPhone?.trim() || null,
      ],
    );

    const branch = res.rows[0]!;
    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      providerId,
      action: 'BRANCH_CREATED',
      targetType: 'branches',
      targetId: (branch as { id: string }).id,
      correlationId: req.correlationId ?? 'unknown',
    });

    return { branch };
  }

  @Get('providers/:providerId/branches')
  async listBranches(@Req() req: RequestWithPrincipal, @Param('providerId') providerId: string) {
    const principal = req.principal!;
    // Check if owner/platform or branch-scoped member
    const isOwnerOrPlatform = principal.memberships.some(
      (m) => m.providerId === providerId && m.role === 'PROVIDER_OWNER' && m.status === 'ACTIVE',
    ) || principal.platformRoles.length > 0;

    if (isOwnerOrPlatform) {
      authorizeOrThrow(principal, 'BRANCH_READ', { providerId });
      const res = await this.db.query(
        `SELECT id, provider_id, branch_name, city, locality, address, timezone, status
         FROM bookkaro.branches WHERE provider_id = $1 ORDER BY created_at ASC`,
        [providerId],
      );
      return { branches: res.rows };
    }

    const assignedBranchIds = principal.memberships
      .filter((m) => m.providerId === providerId && m.status === 'ACTIVE' && m.branchId)
      .map((m) => m.branchId!);

    if (assignedBranchIds.length === 0) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'No branch access.' });
    }

    const res = await this.db.query(
      `SELECT id, provider_id, branch_name, city, locality, address, timezone, status
       FROM bookkaro.branches
       WHERE provider_id = $1 AND id = ANY($2::uuid[])`,
      [providerId, assignedBranchIds],
    );
    return { branches: res.rows };
  }

  @Patch('providers/:providerId/branches/:branchId')
  async updateBranch(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
    @Body()
    body: Partial<CreateBranchDto> & {
      expectedVersion?: number;
    },
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'BRANCH_UPDATE', {
      providerId,
      branchId,
    });

    const cur = await this.db.query<{
      id: string;
      branch_name: string;
      city: string;
      locality: string;
      address: unknown;
      timezone: string;
      public_contact_phone: string | null;
      status: string;
      schedule_version: number;
    }>(
      `SELECT id, branch_name, city, locality, address, timezone, public_contact_phone, status, schedule_version
       FROM bookkaro.branches
       WHERE id = $1 AND provider_id = $2`,
      [branchId, providerId],
    );

    if (cur.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Branch not found.' });
    }
    const existing = cur.rows[0]!;
    if (
      typeof body?.expectedVersion === 'number' &&
      existing.schedule_version !== body.expectedVersion
    ) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'Branch schedule_version has changed. Refresh and retry.',
        currentVersion: existing.schedule_version,
      });
    }

    const hasCoords =
      typeof body?.latitude === 'number' && typeof body?.longitude === 'number';
    const nextAddress = body?.address ? JSON.stringify(body.address) : null;

    const updated = await this.db.query(
      `UPDATE bookkaro.branches
       SET branch_name = COALESCE($3, branch_name),
           city = COALESCE($4, city),
           locality = COALESCE($5, locality),
           address = COALESCE($6::jsonb, address),
           location = CASE
             WHEN $7::double precision IS NOT NULL AND $8::double precision IS NOT NULL
               THEN ST_SetSRID(ST_MakePoint($8, $7), 4326)::geography
             ELSE location
           END,
           timezone = COALESCE($9, timezone),
           public_contact_phone = COALESCE($10, public_contact_phone),
           schedule_version = schedule_version + 1,
           updated_at = now()
       WHERE id = $1 AND provider_id = $2
       RETURNING id, provider_id, branch_name, city, locality, address, timezone, public_contact_phone, status, schedule_version`,
      [
        branchId,
        providerId,
        body?.branchName?.trim() || null,
        body?.city?.trim() || null,
        body?.locality?.trim() || null,
        nextAddress,
        hasCoords ? body.latitude : null,
        hasCoords ? body.longitude : null,
        body?.timezone?.trim() || null,
        body?.publicContactPhone?.trim() || null,
      ],
    );

    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      providerId,
      action: 'BRANCH_UPDATED',
      targetType: 'branches',
      targetId: branchId,
      correlationId: req.correlationId ?? 'unknown',
      redactedBefore: {
        branchName: existing.branch_name,
        city: existing.city,
        locality: existing.locality,
        timezone: existing.timezone,
      },
      redactedAfter: body ?? {},
    });

    return { branch: updated.rows[0] };
  }

  @Get('providers/:providerId/memberships')
  async listMemberships(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'MEMBERSHIP_LIST', { providerId });

    const res = await this.db.query(
      `SELECT m.id, m.user_id, m.provider_id, m.branch_id, m.role, m.status, m.created_at, m.revoked_at
       FROM bookkaro.provider_memberships m
       WHERE m.provider_id = $1
       ORDER BY m.created_at DESC`,
      [providerId],
    );
    return { memberships: res.rows };
  }

  @Post('providers/:providerId/memberships/:membershipId/revoke')
  async revokeMembership(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('membershipId') membershipId: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'MEMBERSHIP_REVOKE', { providerId });

    const updated = await this.db.withTransaction(async (client) => {
      const res = await client.query<{ id: string; user_id: string; role: string }>(
        `UPDATE bookkaro.provider_memberships
         SET status = 'REVOKED', revoked_at = now(), revoked_by = $3
         WHERE id = $1 AND provider_id = $2 AND status = 'ACTIVE'
         RETURNING id, user_id, role`,
        [membershipId, providerId, principal.userId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Active membership not found.' });
      }
      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'MEMBERSHIP_REVOKED',
          targetType: 'provider_memberships',
          targetId: membershipId,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );
      return res.rows[0];
    });

    return { membership: updated };
  }

  @Post('providers/:providerId/invitations')
  async createInvitation(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() body: CreateInvitationDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'INVITATION_CREATE', {
      providerId,
      branchId: body?.branchId,
    });

    if (
      !body?.branchId ||
      (body.role !== 'BRANCH_MANAGER' && body.role !== 'SERVICE_STAFF') ||
      (!body.intendedPhoneE164 && !body.intendedEmail)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'branchId, permitted branch role, and intendedPhoneE164 or intendedEmail are required.',
      });
    }

    const rawToken = randomBytes(24).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    const invitation = await this.db.withTransaction(async (client) => {
      const planRes = await client.query<{ max_staff: string | null }>(
        `SELECT cpv.entitlements->>'maxStaff' AS max_staff
         FROM bookkaro.provider_agreements pa
         JOIN bookkaro.commercial_plan_versions cpv ON cpv.id = pa.plan_version_id
         WHERE pa.provider_id = $1
           AND pa.status = 'ACTIVE'
           AND pa.effective_range @> now()
         ORDER BY pa.created_at DESC
         LIMIT 1`,
        [providerId],
      );
      const rawMaxStaff = planRes.rows[0]?.max_staff;
      const maxStaffLimit =
        rawMaxStaff !== null && rawMaxStaff !== undefined && Number.isFinite(Number(rawMaxStaff))
          ? Number(rawMaxStaff)
          : null;
      await this.offboardingPrivacy.assertStaffEntitlementAvailable(
        client,
        providerId,
        maxStaffLimit,
      );

      const res = await client.query<{ id: string; expires_at: Date }>(
        `INSERT INTO bookkaro.staff_invitations (
           provider_id, branch_id, intended_phone_e164, intended_email, role,
           token_sha256, invited_by, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '24 hours')
         RETURNING id, expires_at`,
        [
          providerId,
          body.branchId,
          body.intendedPhoneE164 ?? null,
          body.intendedEmail ?? null,
          body.role,
          tokenHash,
          principal.userId,
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'STAFF_INVITATION_CREATED',
          targetType: 'staff_invitations',
          targetId: res.rows[0]!.id,
          correlationId: req.correlationId ?? 'unknown',
          redactedAfter: { branchId: body.branchId, role: body.role },
        },
        client,
      );

      return res.rows[0]!;
    });

    return {
      invitationId: invitation.id,
      expiresAt: invitation.expires_at,
      oneTimeToken: rawToken,
    };
  }

  @Post('providers/:providerId/invitations/:invitationId/revoke')
  async revokeInvitation(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('invitationId') invitationId: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'INVITATION_REVOKE', { providerId });

    const res = await this.db.query(
      `UPDATE bookkaro.staff_invitations
       SET revoked_at = now(), revoked_by = $3
       WHERE id = $1 AND provider_id = $2 AND consumed_at IS NULL AND revoked_at IS NULL
       RETURNING id`,
      [invitationId, providerId, principal.userId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Pending invitation not found.',
      });
    }

    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      providerId,
      action: 'STAFF_INVITATION_REVOKED',
      targetType: 'staff_invitations',
      targetId: invitationId,
      correlationId: req.correlationId ?? 'unknown',
    });

    return { ok: true };
  }

  @Post('invitations/accept')
  async acceptInvitation(@Req() req: RequestWithPrincipal, @Body() body: AcceptInvitationDto) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'INVITATION_ACCEPT');

    if (!body?.token?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'token is required.' });
    }

    const tokenHash = createHash('sha256').update(body.token.trim()).digest('hex');

    const accepted = await this.db.withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        provider_id: string;
        branch_id: string;
        intended_phone_e164: string | null;
        intended_email: string | null;
        role: 'BRANCH_MANAGER' | 'SERVICE_STAFF';
        expires_at: Date;
        consumed_at: Date | null;
        revoked_at: Date | null;
      }>(
        `SELECT id, provider_id, branch_id, intended_phone_e164, intended_email, role,
                expires_at, consumed_at, revoked_at
         FROM bookkaro.staff_invitations
         WHERE token_sha256 = $1
         FOR UPDATE`,
        [tokenHash],
      );

      if (invRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invitation not found.' });
      }
      const inv = invRes.rows[0]!;

      if (inv.revoked_at || inv.consumed_at || new Date(inv.expires_at).getTime() <= Date.now()) {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: 'Invitation is expired, revoked, or already consumed.',
        });
      }

      // Verify authenticated intended recipient
      const phoneMatch =
        inv.intended_phone_e164 &&
        principal.phoneE164 &&
        inv.intended_phone_e164 === principal.phoneE164;
      const emailMatch =
        inv.intended_email &&
        principal.email &&
        inv.intended_email.toLowerCase() === principal.email.toLowerCase();

      if (!phoneMatch && !emailMatch) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Authenticated account does not match the intended invitation recipient.',
        });
      }

      // Never reactivate a previously revoked membership via an old invite replay
      const priorRevoked = await client.query(
        `SELECT 1 FROM bookkaro.provider_memberships
         WHERE user_id = $1 AND provider_id = $2 AND branch_id = $3 AND status = 'REVOKED'
           AND revoked_at >= $4`,
        [principal.userId, inv.provider_id, inv.branch_id, inv.expires_at],
      );
      if (priorRevoked.rows.length > 0) {
        throw new ConflictException({
          code: 'STATE_CONFLICT',
          message: 'Revoked membership cannot be reactivated by replaying an invitation.',
        });
      }

      await client.query(
        `UPDATE bookkaro.staff_invitations
         SET consumed_at = now(), consumed_by = $2
         WHERE id = $1`,
        [inv.id, principal.userId],
      );

      const memRes = await client.query<{ id: string; role: string }>(
        `INSERT INTO bookkaro.provider_memberships (
           user_id, provider_id, branch_id, role, status, created_by
         ) VALUES ($1, $2, $3, $4, 'ACTIVE', $1)
         RETURNING id, role`,
        [principal.userId, inv.provider_id, inv.branch_id, inv.role],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: inv.role,
          providerId: inv.provider_id,
          action: 'STAFF_INVITATION_ACCEPTED',
          targetType: 'provider_memberships',
          targetId: memRes.rows[0]!.id,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );

      return {
        membershipId: memRes.rows[0]!.id,
        providerId: inv.provider_id,
        branchId: inv.branch_id,
        role: inv.role,
      };
    });

    return accepted;
  }
}
