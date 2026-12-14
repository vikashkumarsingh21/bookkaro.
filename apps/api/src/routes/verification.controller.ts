import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { VerificationDecisionDto } from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { evaluatePublicationReadiness } from '../catalogue/catalogue-validators.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class VerificationController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Post('providers/:providerId/verification/submit')
  async submitForVerification(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'VERIFICATION_SUBMIT', { providerId });

    const created = await this.db.withTransaction(async (client) => {
      const caseRes = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.verification_cases (provider_id, submitted_by, decision)
         VALUES ($1, $2, 'PENDING')
         RETURNING id, decision, created_at`,
        [providerId, principal.userId],
      );

      await client.query(
        `UPDATE bookkaro.providers
         SET status = 'VERIFICATION_REVIEW', version = version + 1, updated_at = now()
         WHERE id = $1 AND status IN ('DRAFT', 'VERIFICATION_REVIEW')`,
        [providerId],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'VERIFICATION_SUBMITTED',
          targetType: 'verification_cases',
          targetId: caseRes.rows[0]!.id,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );

      return caseRes.rows[0];
    });

    return { verificationCase: created };
  }

  @Post('providers/:providerId/verification/decisions')
  async decideVerification(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() body: VerificationDecisionDto,
  ) {
    const principal = req.principal!;
    // Enforces VERIFICATION_ADMIN or SUPER_ADMIN with aal2 MFA
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_REVIEW', { providerId });

    if (!body?.reason?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'A recorded reason is required for verification decisions.',
      });
    }

    const result = await this.db.withTransaction(async (client) => {
      const provRes = await client.query<{ version: number; status: string }>(
        `SELECT version, status FROM bookkaro.providers WHERE id = $1 FOR UPDATE`,
        [providerId],
      );
      if (provRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
      }
      if (provRes.rows[0]!.version !== body.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Stale provider version: expected ${body.expectedVersion}, current ${provRes.rows[0]!.version}.`,
        });
      }

      const nextProviderStatus = body.decision === 'APPROVED' ? 'APPROVED' : 'DRAFT';
      await client.query(
        `UPDATE bookkaro.providers
         SET status = $2,
             verification_scope = $3::jsonb,
             version = version + 1,
             updated_at = now()
         WHERE id = $1`,
        [providerId, nextProviderStatus, JSON.stringify(body.verificationScope ?? {})],
      );

      const caseRes = await client.query(
        `UPDATE bookkaro.verification_cases
         SET decision = $2, reviewer_id = $3, reason = $4,
             verification_scope = $5::jsonb, expires_on = $6::date, decided_at = now()
         WHERE id = (
           SELECT id FROM bookkaro.verification_cases
           WHERE provider_id = $1
           ORDER BY created_at DESC LIMIT 1
         )
         RETURNING id, decision, decided_at`,
        [
          providerId,
          body.decision,
          principal.userId,
          body.reason.trim(),
          JSON.stringify(body.verificationScope ?? {}),
          body.expiresOn ?? null,
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'VERIFICATION_DECISION_RECORDED',
          targetType: 'providers',
          targetId: providerId,
          correlationId: req.correlationId ?? 'unknown',
          reason: body.reason.trim(),
          redactedAfter: { decision: body.decision, nextProviderStatus },
        },
        client,
      );

      return { decision: body.decision, providerStatus: nextProviderStatus, case: caseRes.rows[0] };
    });

    return result;
  }

  @Get('providers/:providerId/readiness')
  async getReadiness(@Req() req: RequestWithPrincipal, @Param('providerId') providerId: string) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'PROVIDER_READ', { providerId });

    const report = await this.computeReadiness(providerId);
    return report;
  }

  @Post('providers/:providerId/publish')
  async publishProvider(@Req() req: RequestWithPrincipal, @Param('providerId') providerId: string) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'PUBLICATION_MANAGE', { providerId });

    const report = await this.computeReadiness(providerId);
    if (!report.catalogueEligible) {
      throw new ConflictException({
        code: 'STATE_CONFLICT',
        message: `Provider cannot be published. Blocking items: ${report.blockingItems.join('; ')}`,
      });
    }

    await this.db.withTransaction(async (client) => {
      const published = await client.query(
        `UPDATE bookkaro.providers SET status='PUBLISHED',version=version+1,updated_at=now()
         WHERE id=$1 AND status IN ('APPROVED','PUBLISHED') RETURNING id`,
        [providerId],
      );
      if (!published.rowCount) throw new ConflictException('Provider approval changed.');
      const branches = await client.query(
        `UPDATE bookkaro.branches b SET status='ACTIVE',updated_at=now()
         FROM bookkaro.providers p WHERE p.id=$1 AND b.provider_id=p.id AND b.status IN ('DRAFT','ACTIVE')
         AND b.location IS NOT NULL AND b.public_contact_phone IS NOT NULL
         AND (p.primary_category='SALON_APPOINTMENT' OR b.response_policy IS NOT NULL)
         AND CASE p.primary_category
           WHEN 'HOTEL_STAY' THEN EXISTS (SELECT 1 FROM bookkaro.hotel_room_types t
             JOIN bookkaro.hotel_rate_plan_versions r ON r.room_type_id=t.id AND r.status='PUBLISHED'
             JOIN bookkaro.hotel_nightly_inventory i ON i.room_type_id=t.id AND i.total_units>0
             WHERE t.branch_id=b.id AND t.status='ACTIVE')
           WHEN 'RESTAURANT_TABLE' THEN EXISTS (SELECT 1 FROM bookkaro.restaurant_session_rules s
             JOIN bookkaro.restaurant_session_table_eligibility e ON e.session_rule_id=s.id AND e.enabled
             JOIN bookkaro.restaurant_tables t ON t.id=e.table_id AND t.status='ACTIVE'
             WHERE s.branch_id=b.id AND s.status='ACTIVE')
           ELSE EXISTS (SELECT 1 FROM bookkaro.services s JOIN bookkaro.service_unit_eligibility e
             ON e.service_id=s.id AND e.enabled JOIN bookkaro.capacity_units u ON u.id=e.capacity_unit_id
             AND u.kind='STAFF' AND u.status='ACTIVE' WHERE s.branch_id=b.id AND s.status='ACTIVE') END
         RETURNING b.id`,
        [providerId],
      );
      if (!branches.rowCount)
        throw new ConflictException('Configure an eligible branch, response hours and capacity.');
      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'PROVIDER_PUBLISHED',
          targetType: 'providers',
          targetId: providerId,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );
    });

    return { ok: true, status: 'PUBLISHED' };
  }

  @Post('providers/:providerId/unpublish')
  async unpublishProvider(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'PUBLICATION_MANAGE', { providerId });

    await this.db.withTransaction(async (client) => {
      await client.query(
        `UPDATE bookkaro.providers
         SET status = 'APPROVED', version = version + 1, updated_at = now()
         WHERE id = $1 AND status = 'PUBLISHED'`,
        [providerId],
      );
      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'PROVIDER_UNPUBLISHED',
          targetType: 'providers',
          targetId: providerId,
          correlationId: req.correlationId ?? 'unknown',
        },
        client,
      );
    });

    return { ok: true, status: 'APPROVED' };
  }

  private async computeReadiness(providerId: string) {
    const provRes = await this.db.query<{
      id: string;
      status: string;
      primary_category: string;
      display_name: string;
    }>(`SELECT id, status, primary_category, display_name FROM bookkaro.providers WHERE id = $1`, [
      providerId,
    ]);
    if (provRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Provider not found.' });
    }
    const prov = provRes.rows[0]!;

    const [catRes, branchRes, verRes, policyRes, agrRes] = await Promise.all([
      this.db.query<{ is_launch_active: boolean }>(
        `SELECT is_launch_active FROM bookkaro.categories WHERE code = $1`,
        [prov.primary_category],
      ),
      this.db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM bookkaro.branches
         WHERE provider_id = $1 AND location IS NOT NULL AND public_contact_phone IS NOT NULL`,
        [providerId],
      ),
      this.db.query<{ decision: string }>(
        `SELECT decision FROM bookkaro.verification_cases
         WHERE provider_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [providerId],
      ),
      this.db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM bookkaro.policy_versions
         WHERE provider_id = $1 AND status = 'PUBLISHED'`,
        [providerId],
      ),
      this.db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM bookkaro.provider_agreements
         WHERE provider_id = $1 AND status = 'ACTIVE' AND accepted_at IS NOT NULL`,
        [providerId],
      ),
    ]);

    let hasOffering = false;
    let hasInventory = false;
    if (prov.primary_category === 'HOTEL_STAY') {
      const r = await this.db.query<{ rooms: string; inv: string }>(
        `SELECT
           (SELECT COUNT(*)::text FROM bookkaro.hotel_room_types WHERE provider_id = $1 AND status = 'ACTIVE') AS rooms,
           (SELECT COUNT(*)::text FROM bookkaro.hotel_nightly_inventory WHERE provider_id = $1 AND total_units > 0) AS inv`,
        [providerId],
      );
      hasOffering = Number(r.rows[0]?.rooms ?? '0') > 0;
      hasInventory = Number(r.rows[0]?.inv ?? '0') > 0;
    } else if (prov.primary_category === 'RESTAURANT_TABLE') {
      const r = await this.db.query<{ sess: string; tbl: string }>(
        `SELECT
           (SELECT COUNT(*)::text FROM bookkaro.restaurant_session_rules WHERE provider_id = $1 AND status = 'ACTIVE') AS sess,
           (SELECT COUNT(*)::text FROM bookkaro.restaurant_tables WHERE provider_id = $1 AND status = 'ACTIVE') AS tbl`,
        [providerId],
      );
      hasOffering = Number(r.rows[0]?.sess ?? '0') > 0;
      hasInventory = Number(r.rows[0]?.tbl ?? '0') > 0;
    } else if (prov.primary_category === 'SALON_APPOINTMENT') {
      const r = await this.db.query<{ srv: string; staff: string }>(
        `SELECT
           (SELECT COUNT(*)::text FROM bookkaro.services WHERE provider_id = $1 AND status = 'ACTIVE') AS srv,
           (SELECT COUNT(*)::text FROM bookkaro.capacity_units WHERE provider_id = $1 AND kind = 'STAFF' AND status = 'ACTIVE') AS staff`,
        [providerId],
      );
      hasOffering = Number(r.rows[0]?.srv ?? '0') > 0;
      hasInventory = Number(r.rows[0]?.staff ?? '0') > 0;
    }

    return evaluatePublicationReadiness({
      providerId,
      providerStatus: prov.status,
      checks: {
        supportedLaunchCategory: Boolean(catRes.rows[0]?.is_launch_active),
        approvedVerification: verRes.rows[0]?.decision === 'APPROVED',
        validBranchAddressAndCoords: Number(branchRes.rows[0]?.cnt ?? '0') > 0,
        publicIdentityAndContact:
          Boolean(prov.display_name?.trim()) && Number(branchRes.rows[0]?.cnt ?? '0') > 0,
        configuredCategoryOffering: hasOffering,
        categoryInventoryConfigured: hasInventory,
        customerPolicyConfigured: Number(policyRes.rows[0]?.cnt ?? '0') > 0,
        commercialSetupComplete: Number(agrRes.rows[0]?.cnt ?? '0') > 0,
        notSuspended: prov.status !== 'SUSPENDED' && prov.status !== 'DEACTIVATED',
      },
    });
  }
}
