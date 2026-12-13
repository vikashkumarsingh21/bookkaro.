import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AuthenticatedPrincipal,
  CreateLeadDto,
  UpdateLeadStageDto,
} from '@bookkaro/contracts';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

@Injectable()
export class CrmOnboardingService {
  constructor(private readonly db: DatabaseService) {}

  async createOrGetLead(principal: AuthenticatedPrincipal, dto: CreateLeadDto) {
    if (dto.source === 'SALES_LEAD') {
      authorizeOrThrow(principal, 'CRM_LEAD_WRITE');
    } else {
      authorizeOrThrow(principal, 'PROVIDER_DRAFT_CREATE');
    }

    if (!dto.canonicalIntakeKey?.trim() || !dto.businessName?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'canonicalIntakeKey and businessName are required.',
      });
    }

    const leadRef = `LEAD-${randomBytes(4).toString('hex').toUpperCase()}`;
    return this.db.withTransaction(async (client) => {
      // Flag potential duplicate without auto-merging live tenants
      const dupRes = await client.query<{ id: string }>(
        `SELECT id FROM bookkaro.providers
         WHERE lower(display_name) = lower($1)
         LIMIT 1`,
        [dto.businessName.trim()],
      );
      const potentialDupId = dupRes.rows[0]?.id ?? null;

      const ins = await client.query<{
        id: string;
        lead_ref: string;
        stage: string;
        version: number;
      }>(
        `INSERT INTO bookkaro.crm_leads (
           lead_ref, source, canonical_intake_key, business_name, category_code,
           city, locality, contact_name, contact_phone_e164, assigned_owner_id,
           stage, next_action, potential_duplicate_provider_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'CAPTURED', $11, $12)
         ON CONFLICT (canonical_intake_key) DO NOTHING
         RETURNING id, lead_ref, stage, version`,
        [
          leadRef,
          dto.source,
          dto.canonicalIntakeKey.trim(),
          dto.businessName.trim(),
          dto.categoryCode,
          dto.city || 'Patna',
          dto.locality || '',
          dto.contactName.trim(),
          dto.contactPhoneE164.trim(),
          dto.source === 'SALES_LEAD' ? principal.userId : null,
          dto.nextAction ?? null,
          potentialDupId,
        ],
      );

      if (ins.rows.length === 0) {
        const existing = await client.query(
          `SELECT id, lead_ref, stage, converted_provider_id, version
           FROM bookkaro.crm_leads
           WHERE canonical_intake_key = $1`,
          [dto.canonicalIntakeKey.trim()],
        );
        return existing.rows[0];
      }

      const lead = ins.rows[0]!;
      await client.query(
        `INSERT INTO bookkaro.crm_lead_activities (
           lead_id, actor_id, activity_type, new_stage, notes
         ) VALUES ($1, $2, 'STAGE_CHANGE', 'CAPTURED', $3)`,
        [lead.id, principal.userId, `Intake captured via ${dto.source}`],
      );

      return lead;
    });
  }

  async updateLeadStage(
    principal: AuthenticatedPrincipal,
    leadId: string,
    dto: UpdateLeadStageDto,
  ) {
    authorizeOrThrow(principal, 'CRM_LEAD_WRITE');
    // Sales stage LIVE cannot be set directly; it reflects actual publication only
    if (dto.stage === 'LIVE') {
      throw new BadRequestException({
        code: 'LIVE_REQUIRES_PUBLICATION',
        message: 'LIVE stage reflects actual provider publication, not a manual CRM label.',
      });
    }

    return this.db.withTransaction(async (client) => {
      const leadRes = await client.query<{
        id: string;
        stage: string;
        version: number;
      }>(
        `SELECT id, stage, version
         FROM bookkaro.crm_leads
         WHERE id = $1
         FOR UPDATE`,
        [leadId],
      );
      if (leadRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lead not found.' });
      }
      const lead = leadRes.rows[0]!;
      if (lead.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Expected version ${String(dto.expectedVersion)}, found ${String(lead.version)}.`,
        });
      }

      const upd = await client.query(
        `UPDATE bookkaro.crm_leads
         SET stage = $2, next_action = COALESCE($3, next_action),
             version = version + 1, updated_at = now()
         WHERE id = $1
         RETURNING id, lead_ref, stage, version`,
        [leadId, dto.stage, dto.nextAction ?? null],
      );

      await client.query(
        `INSERT INTO bookkaro.crm_lead_activities (
           lead_id, actor_id, activity_type, previous_stage, new_stage, notes
         ) VALUES ($1, $2, 'STAGE_CHANGE', $3, $4, $5)`,
        [leadId, principal.userId, lead.stage, dto.stage, dto.notes.trim()],
      );

      return upd.rows[0];
    });
  }

  /**
   * Transactional, idempotent conversion of canonical intake to a Provider record.
   * Repeated or concurrent conversion returns the same providerId without duplicating tenants.
   */
  async convertLeadToProvider(principal: AuthenticatedPrincipal, leadId: string) {
    authorizeOrThrow(principal, 'CRM_LEAD_CONVERT');

    return this.db.withTransaction(async (client) => {
      const leadRes = await client.query<{
        id: string;
        lead_ref: string;
        business_name: string;
        category_code: string;
        converted_provider_id: string | null;
        stage: string;
      }>(
        `SELECT id, lead_ref, business_name, category_code, converted_provider_id, stage
         FROM bookkaro.crm_leads
         WHERE id = $1
         FOR UPDATE`,
        [leadId],
      );
      if (leadRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lead not found.' });
      }
      const lead = leadRes.rows[0]!;
      if (lead.converted_provider_id) {
        return {
          leadId: lead.id,
          providerId: lead.converted_provider_id,
          alreadyConverted: true,
        };
      }

      const provRef = `PRV-${randomBytes(4).toString('hex').toUpperCase()}`;
      const provIns = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.providers (
           provider_ref, legal_name, display_name, primary_category, status
         ) VALUES ($1, $2, $2, $3, 'DRAFT')
         RETURNING id`,
        [provRef, lead.business_name, lead.category_code],
      );
      const providerId = provIns.rows[0]!.id;

      await client.query(
        `UPDATE bookkaro.crm_leads
         SET converted_provider_id = $2, stage = 'VERIFICATION',
             version = version + 1, updated_at = now()
         WHERE id = $1`,
        [lead.id, providerId],
      );

      await client.query(
        `INSERT INTO bookkaro.crm_lead_activities (
           lead_id, actor_id, activity_type, previous_stage, new_stage, notes
         ) VALUES ($1, $2, 'CONVERSION', $3, 'VERIFICATION', $4)`,
        [lead.id, principal.userId, lead.stage, `Converted to provider ${providerId} (${provRef})`],
      );

      return { leadId: lead.id, providerId, providerRef: provRef, alreadyConverted: false };
    });
  }
}
