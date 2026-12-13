import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AcceptAgreementDto,
  AuthenticatedPrincipal,
  CreatePlanDraftDto,
} from '@bookkaro/contracts';
import { normalizeRateToFraction } from '@bookkaro/contracts';
import type { PoolClient } from 'pg';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Injectable()
export class AgreementsService {
  constructor(private readonly db: DatabaseService) {}

  async createPlanDraft(principal: AuthenticatedPrincipal, dto: CreatePlanDraftDto) {
    authorizeOrThrow(principal, 'COMMERCIAL_PLAN_MANAGE');

    if (!dto.planCode?.trim() || dto.currency !== 'INR') {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'planCode and INR currency are required.',
      });
    }

    if (dto.mode === 'SUBSCRIPTION') {
      const hasAmount =
        typeof dto.calculationRules.subscriptionMinor === 'number' &&
        Number.isInteger(dto.calculationRules.subscriptionMinor) &&
        dto.calculationRules.subscriptionMinor >= 0;
      if (!hasAmount) {
        throw new BadRequestException({
          code: 'MISSING_PLAN_PRICE',
          message: 'Subscription plan requires explicit non-negative subscriptionMinor.',
        });
      }
      if (
        dto.calculationRules.subscriptionMinor === 0 &&
        !dto.calculationRules.isExplicitZeroTrial
      ) {
        throw new BadRequestException({
          code: 'IMPLICIT_FREE_PLAN_FORBIDDEN',
          message: 'Zero-charge plans require explicit isExplicitZeroTrial=true and defined terms.',
        });
      }
    } else if (dto.mode === 'COMMISSION') {
      if (!dto.calculationRules.rateFraction) {
        throw new BadRequestException({
          code: 'MISSING_COMMISSION_RATE',
          message: 'Commission plan requires explicit rateFraction.',
        });
      }
      // Validate exact 6-decimal fraction
      dto.calculationRules.rateFraction = normalizeRateToFraction({
        kind: 'FRACTION',
        value: dto.calculationRules.rateFraction,
      });
    }

    const res = await this.db.query<{
      id: string;
      plan_code: string;
      version: number;
      mode: string;
      status: string;
    }>(
      `WITH next_ver AS (
         SELECT COALESCE(MAX(version), 0) + 1 AS v
         FROM bookkaro.commercial_plan_versions
         WHERE plan_code = $1
       )
       INSERT INTO bookkaro.commercial_plan_versions (
         plan_code, version, mode, currency, entitlements, calculation_rules,
         billing_period_rules, rounding_rules, tax_rules, status
       )
       SELECT $1, next_ver.v, $2, 'INR', $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, 'DRAFT'
       FROM next_ver
       RETURNING id, plan_code, version, mode, status`,
      [
        dto.planCode.trim(),
        dto.mode,
        JSON.stringify(dto.entitlements ?? {}),
        JSON.stringify(dto.calculationRules),
        JSON.stringify(dto.billingPeriodRules),
        JSON.stringify(dto.roundingRules),
        JSON.stringify(dto.taxRules),
      ],
    );
    return res.rows[0];
  }

  async publishPlanVersion(principal: AuthenticatedPrincipal, planVersionId: string) {
    authorizeOrThrow(principal, 'COMMERCIAL_PLAN_MANAGE');
    const res = await this.db.query<{ id: string; status: string; published_at: string }>(
      `UPDATE bookkaro.commercial_plan_versions
       SET status = 'PUBLISHED', published_at = now(), published_by = $2
       WHERE id = $1 AND status = 'DRAFT'
       RETURNING id, status, published_at`,
      [planVersionId, principal.userId],
    );
    if (res.rows.length === 0) {
      throw new ConflictException({
        code: 'INVALID_PLAN_STATE',
        message: 'Plan version not found or already published.',
      });
    }
    return res.rows[0];
  }

  async acceptAgreement(
    principal: AuthenticatedPrincipal,
    providerId: string,
    dto: AcceptAgreementDto,
  ) {
    if (dto.acceptanceMethod === 'PROVIDER_PORTAL') {
      authorizeOrThrow(principal, 'AGREEMENT_ACCEPT', { providerId });
    } else if (dto.acceptanceMethod === 'OFFLINE_SIGNED_DOCUMENT') {
      // Finance admin may record signed offline evidence, but must supply the signed evidence ref
      authorizeOrThrow(principal, 'AGREEMENT_ACTIVATE');
    } else {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Valid acceptanceMethod is required.',
      });
    }

    if (!dto.acceptanceEvidenceRef?.trim() || !dto.termsVersion?.trim()) {
      throw new BadRequestException({
        code: 'MISSING_ACCEPTANCE_EVIDENCE',
        message: 'acceptanceEvidenceRef and termsVersion are required.',
      });
    }

    const planRes = await this.db.query<{
      id: string;
      mode: string;
      status: string;
      calculation_rules: Record<string, unknown>;
      rounding_rules: Record<string, unknown>;
      billing_period_rules: Record<string, unknown>;
    }>(
      `SELECT id, mode, status, calculation_rules, rounding_rules, billing_period_rules
       FROM bookkaro.commercial_plan_versions
       WHERE id = $1`,
      [dto.planVersionId],
    );
    if (planRes.rows.length === 0 || planRes.rows[0]!.status !== 'PUBLISHED') {
      throw new BadRequestException({
        code: 'PLAN_NOT_PUBLISHED',
        message: 'Agreements can only reference a PUBLISHED commercial plan version.',
      });
    }
    const plan = planRes.rows[0]!;

    const rateFraction =
      dto.rateFraction !== undefined && dto.rateFraction !== null
        ? normalizeRateToFraction({ kind: 'FRACTION', value: dto.rateFraction })
        : (plan.calculation_rules.rateFraction as string | null) ?? null;

    const subscriptionMinor =
      dto.subscriptionMinor !== undefined && dto.subscriptionMinor !== null
        ? dto.subscriptionMinor
        : (plan.calculation_rules.subscriptionMinor as number | null) ?? null;

    const effectiveRange = `[${dto.effectiveStartIso},${dto.effectiveEndIso ?? ''})`;

    const res = await this.db.query(
      `INSERT INTO bookkaro.provider_agreements (
         provider_id, plan_version_id, effective_range, accepted_at, accepted_by_user_id,
         acceptance_method, acceptance_evidence_ref, terms_version,
         rate_fraction, subscription_minor, rules_snapshot, grace_rules, currency, status
       ) VALUES ($1, $2, $3::tstzrange, now(), $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, 'INR', 'DRAFT')
       RETURNING id, provider_id, plan_version_id, status, accepted_at, version`,
      [
        providerId,
        dto.planVersionId,
        effectiveRange,
        principal.userId,
        dto.acceptanceMethod,
        dto.acceptanceEvidenceRef.trim(),
        dto.termsVersion.trim(),
        rateFraction,
        subscriptionMinor,
        JSON.stringify({
          mode: plan.mode,
          roundingRules: plan.rounding_rules,
          billingPeriodRules: plan.billing_period_rules,
          calculationRules: plan.calculation_rules,
        }),
        JSON.stringify({
          graceDays: dto.graceDays ?? null,
          pauseNewRequestsWhenOverdue: Boolean(dto.pauseNewRequestsWhenOverdue),
        }),
      ],
    );
    return res.rows[0];
  }

  async activateAgreement(
    principal: AuthenticatedPrincipal,
    providerId: string,
    agreementId: string,
    expectedVersion: number,
  ) {
    authorizeOrThrow(principal, 'AGREEMENT_ACTIVATE');

    return this.db.withTransaction(async (client) => {
      // Lock provider row to coordinate with request creation and overlapping activation
      await client.query(`SELECT id FROM bookkaro.providers WHERE id = $1 FOR UPDATE`, [providerId]);

      const agRes = await client.query<{
        id: string;
        status: string;
        accepted_at: string | null;
        acceptance_evidence_ref: string | null;
        version: number;
      }>(
        `SELECT id, status, accepted_at, acceptance_evidence_ref, version
         FROM bookkaro.provider_agreements
         WHERE id = $1 AND provider_id = $2
         FOR UPDATE`,
        [agreementId, providerId],
      );
      if (agRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Agreement not found.' });
      }
      const ag = agRes.rows[0]!;
      if (ag.version !== expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Expected agreement version ${String(expectedVersion)}, found ${String(ag.version)}.`,
        });
      }
      if (!ag.accepted_at || !ag.acceptance_evidence_ref) {
        throw new BadRequestException({
          code: 'AGREEMENT_UNACCEPTED',
          message: 'Incomplete or unaccepted agreement cannot be activated.',
        });
      }
      if (ag.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'INVALID_AGREEMENT_STATE',
          message: `Cannot activate agreement in status ${ag.status}.`,
        });
      }

      try {
        const upd = await client.query(
          `UPDATE bookkaro.provider_agreements
           SET status = 'ACTIVE', version = version + 1, updated_at = now()
           WHERE id = $1
           RETURNING id, provider_id, status, effective_range, version`,
          [agreementId],
        );
        return upd.rows[0];
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23P01') {
          throw new ConflictException({
            code: 'OVERLAPPING_ACTIVE_AGREEMENT',
            message: 'Another ACTIVE agreement overlaps this effective date range.',
          });
        }
        throw err;
      }
    });
  }

  /**
   * Selects the single authoritative active agreement for a provider at a given instant.
   * Blocks new booking requests with a readiness error if no active agreement covers the instant.
   */
  async selectAgreementForRequest(client: PoolClient, providerId: string, atIso: string) {
    const res = await client.query<{
      id: string;
      plan_version_id: string;
      rate_fraction: string | null;
      subscription_minor: string | null;
      rules_snapshot: Record<string, unknown>;
    }>(
      `SELECT id, plan_version_id, rate_fraction, subscription_minor, rules_snapshot
       FROM bookkaro.provider_agreements
       WHERE provider_id = $1
         AND status = 'ACTIVE'
         AND effective_range @> $2::timestamptz
       LIMIT 2`,
      [providerId, atIso],
    );
    if (res.rows.length === 0) {
      throw new ConflictException({
        code: 'COMMERCIAL_READINESS_BLOCKED',
        message: 'No active commercial agreement covers the current booking request instant.',
      });
    }
    if (res.rows.length > 1) {
      throw new ConflictException({
        code: 'AMBIGUOUS_ACTIVE_AGREEMENT',
        message: 'Multiple overlapping active agreements detected.',
      });
    }
    return res.rows[0]!;
  }
}
