import { processCompletionOutboxEvent } from './completion-billing.js';
import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  assertSafeMinorAmount,
  calculateCommissionMinor,
  formatCsvNumericCell,
  sanitizeCsvTextCell,
  type AllocateReceiptDto,
  type AuthenticatedPrincipal,
  type IssueInvoiceDto,
  type OpenBillingDisputeDto,
  type RecordReceiptDto,
  type RequestAdjustmentDto,
  type ReverseAllocationDto,
  type RunSubscriptionBillingDto,
} from '@bookkaro/contracts';

import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';
import { computeInvoiceBalanceSummary } from './money-engine.js';

@Injectable()
export class BillingService {
  constructor(private readonly db: DatabaseService) {}

  readonly processCompletionOutboxEvent = processCompletionOutboxEvent;

  async runSubscriptionBilling(principal: AuthenticatedPrincipal, dto: RunSubscriptionBillingDto) {
    authorizeOrThrow(principal, 'FINANCE_BILLING_RUN');

    if (!dto.periodKey?.trim() || !dto.periodStartIso || !dto.periodEndIso) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'periodKey, periodStartIso, and periodEndIso are required.',
      });
    }

    return this.db.withTransaction(async (client) => {
      const agreements = await client.query<{
        id: string;
        provider_id: string;
        plan_version_id: string;
        subscription_minor: string | null;
        rules_snapshot: Record<string, unknown>;
      }>(
        `SELECT pa.id, pa.provider_id, pa.plan_version_id,
                COALESCE(pa.monthly_fee_minor, pa.subscription_minor) AS subscription_minor,
                pa.rules_snapshot
         FROM bookkaro.provider_agreements pa
         JOIN bookkaro.commercial_plan_versions cpv ON cpv.id = pa.plan_version_id
         WHERE pa.status = 'ACTIVE'
           AND COALESCE(pa.model_type, cpv.mode, pa.rules_snapshot->>'mode') = 'SUBSCRIPTION'
           AND ($1::uuid IS NULL OR pa.provider_id = $1::uuid)
           AND pa.effective_range && tstzrange($2::timestamptz, $3::timestamptz, '[)')
         ORDER BY pa.provider_id ASC
         FOR UPDATE OF pa`,
        [dto.providerId ?? null, dto.periodStartIso, dto.periodEndIso],
      );

      const created: Array<{ providerId: string; invoiceId: string; reused: boolean }> = [];
      for (const ag of agreements.rows) {
        const periodRules = (ag.rules_snapshot.billingPeriodRules as Record<string, unknown>) ?? {};
        const billingTimezone =
          typeof periodRules.billingTimezone === 'string'
            ? periodRules.billingTimezone
            : 'Asia/Kolkata';

        if (periodRules.prorationPolicy === 'BLOCK_UNSUPPORTED') {
          throw new ConflictException({
            code: 'PRORATION_POLICY_UNSUPPORTED',
            message: `Provider ${ag.provider_id} requires proration rule approval before billing period ${dto.periodKey}.`,
          });
        }

        const existingOb = await client.query<{ invoice_id: string }>(
          `SELECT invoice_id FROM bookkaro.billing_period_obligations
           WHERE provider_id = $1 AND agreement_id = $2 AND plan_version_id = $3
             AND period_key = $4 AND kind = 'SUBSCRIPTION'`,
          [ag.provider_id, ag.id, ag.plan_version_id, dto.periodKey],
        );

        if (existingOb.rows.length > 0 && existingOb.rows[0]!.invoice_id) {
          created.push({
            providerId: ag.provider_id,
            invoiceId: existingOb.rows[0]!.invoice_id,
            reused: true,
          });
          continue;
        }

        if (ag.subscription_minor === null) {
          throw new ConflictException({
            code: 'MISSING_SUBSCRIPTION_AMOUNT',
            message: `Agreement ${ag.id} has no explicit subscriptionMinor.`,
          });
        }

        const subMinor = Number(assertSafeMinorAmount(BigInt(ag.subscription_minor), false));
        const invoiceRef = `INV-SUB-${randomBytes(4).toString('hex').toUpperCase()}`;
        const invRes = await client.query<{ id: string }>(
          `INSERT INTO bookkaro.provider_invoices (
             invoice_ref, provider_id, agreement_id, plan_version_id, kind, currency,
             billing_timezone, period_start, period_end, cutoff_at, status,
             subtotal_minor, tax_minor, total_minor
           ) VALUES ($1, $2, $3, $4, 'SUBSCRIPTION', 'INR', $5, $6::timestamptz, $7::timestamptz, now(), 'DRAFT', $8, 0, $8)
           RETURNING id`,
          [
            invoiceRef,
            ag.provider_id,
            ag.id,
            ag.plan_version_id,
            billingTimezone,
            dto.periodStartIso,
            dto.periodEndIso,
            subMinor,
          ],
        );
        const invoiceId = invRes.rows[0]!.id;

        const entryRef = `FLE-SUB-${randomBytes(4).toString('hex').toUpperCase()}`;
        await client.query(
          `INSERT INTO bookkaro.financial_line_entries (
             entry_ref, provider_id, currency, line_type, amount_minor,
             agreement_id, plan_version_id, source_operation_key, period_key,
             assigned_invoice_id, actor_id
           ) VALUES ($1, $2, 'INR', 'SUBSCRIPTION_CHARGE', $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT DO NOTHING`,
          [
            entryRef,
            ag.provider_id,
            subMinor,
            ag.id,
            ag.plan_version_id,
            `sub:${ag.provider_id}:${ag.id}:${dto.periodKey}`,
            dto.periodKey,
            invoiceId,
            principal.userId,
          ],
        );

        await client.query(
          `UPDATE bookkaro.financial_line_entries
           SET assigned_invoice_id = $1,
               period_key = COALESCE(period_key, $2)
           WHERE provider_id = $3
             AND line_type = 'ONBOARDING_FEE'
             AND assigned_invoice_id IS NULL`,
          [invoiceId, dto.periodKey, ag.provider_id],
        );

        const sumRes = await client.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount_minor), 0)::text AS total
           FROM bookkaro.financial_line_entries
           WHERE assigned_invoice_id = $1`,
          [invoiceId],
        );
        const totalSubMinor = Number(assertSafeMinorAmount(BigInt(sumRes.rows[0]!.total), false));
        if (totalSubMinor !== subMinor) {
          await client.query(
            `UPDATE bookkaro.provider_invoices
             SET subtotal_minor = $2, total_minor = $2
             WHERE id = $1`,
            [invoiceId, totalSubMinor],
          );
        }

        await client.query(
          `INSERT INTO bookkaro.billing_period_obligations (
             provider_id, agreement_id, plan_version_id, period_key,
             billing_timezone, period_start, period_end, kind, invoice_id
           ) VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, 'SUBSCRIPTION', $8)
           ON CONFLICT DO NOTHING`,
          [
            ag.provider_id,
            ag.id,
            ag.plan_version_id,
            dto.periodKey,
            billingTimezone,
            dto.periodStartIso,
            dto.periodEndIso,
            invoiceId,
          ],
        );

        created.push({ providerId: ag.provider_id, invoiceId, reused: false });
      }

      return { periodKey: dto.periodKey, obligations: created };
    });
  }

  async runCommissionBilling(principal: AuthenticatedPrincipal, dto: RunSubscriptionBillingDto) {
    authorizeOrThrow(principal, 'FINANCE_BILLING_RUN');

    if (!dto.periodKey?.trim() || !dto.periodStartIso || !dto.periodEndIso) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'periodKey, periodStartIso, and periodEndIso are required.',
      });
    }

    return this.db.withTransaction(async (client) => {
      const agreements = await client.query<{
        id: string;
        provider_id: string;
        plan_version_id: string;
        rules_snapshot: Record<string, unknown>;
      }>(
        `SELECT pa.id, pa.provider_id, pa.plan_version_id, pa.rules_snapshot
         FROM bookkaro.provider_agreements pa
         JOIN bookkaro.commercial_plan_versions cpv ON cpv.id = pa.plan_version_id
         WHERE pa.status = 'ACTIVE'
           AND COALESCE(pa.model_type, cpv.mode, pa.rules_snapshot->>'mode') = 'COMMISSION'
           AND ($1::uuid IS NULL OR pa.provider_id = $1::uuid)
           AND pa.effective_range && tstzrange($2::timestamptz, $3::timestamptz, '[)')
         ORDER BY pa.provider_id ASC
         FOR UPDATE OF pa`,
        [dto.providerId ?? null, dto.periodStartIso, dto.periodEndIso],
      );

      const created: Array<{ providerId: string; invoiceId: string; reused: boolean }> = [];
      for (const ag of agreements.rows) {
        const periodRules = (ag.rules_snapshot.billingPeriodRules as Record<string, unknown>) ?? {};
        const billingTimezone =
          typeof periodRules.billingTimezone === 'string'
            ? periodRules.billingTimezone
            : 'Asia/Kolkata';

        const existingOb = await client.query<{ invoice_id: string }>(
          `SELECT invoice_id FROM bookkaro.billing_period_obligations
           WHERE provider_id = $1 AND agreement_id = $2 AND plan_version_id = $3
             AND period_key = $4 AND kind = 'COMMISSION'`,
          [ag.provider_id, ag.id, ag.plan_version_id, dto.periodKey],
        );

        if (existingOb.rows.length > 0 && existingOb.rows[0]!.invoice_id) {
          created.push({
            providerId: ag.provider_id,
            invoiceId: existingOb.rows[0]!.invoice_id,
            reused: true,
          });
          continue;
        }

        const unbilledRes = await client.query<{ id: string; amount_minor: string }>(
          `SELECT id, amount_minor
           FROM bookkaro.financial_line_entries
           WHERE provider_id = $1
             AND assigned_invoice_id IS NULL
             AND line_type IN ('COMMISSION_ACCRUAL', 'ONBOARDING_FEE')
             AND created_at < $2::timestamptz
           FOR UPDATE`,
          [ag.provider_id, dto.periodEndIso],
        );

        let subtotalMinor = 0;
        for (const row of unbilledRes.rows) {
          subtotalMinor += Number(assertSafeMinorAmount(BigInt(row.amount_minor), false));
        }

        const invoiceRef = `INV-COM-${randomBytes(4).toString('hex').toUpperCase()}`;
        const invRes = await client.query<{ id: string }>(
          `INSERT INTO bookkaro.provider_invoices (
             invoice_ref, provider_id, agreement_id, plan_version_id, kind, currency,
             billing_timezone, period_start, period_end, cutoff_at, status,
             subtotal_minor, tax_minor, total_minor
           ) VALUES ($1, $2, $3, $4, 'COMMISSION', 'INR', $5, $6::timestamptz, $7::timestamptz, now(), 'DRAFT', $8, 0, $8)
           RETURNING id`,
          [
            invoiceRef,
            ag.provider_id,
            ag.id,
            ag.plan_version_id,
            billingTimezone,
            dto.periodStartIso,
            dto.periodEndIso,
            subtotalMinor,
          ],
        );
        const invoiceId = invRes.rows[0]!.id;

        if (unbilledRes.rows.length > 0) {
          await client.query(
            `UPDATE bookkaro.financial_line_entries
             SET assigned_invoice_id = $1,
                 period_key = COALESCE(period_key, $2)
             WHERE id = ANY($3::uuid[])`,
            [invoiceId, dto.periodKey, unbilledRes.rows.map((r) => r.id)],
          );
        }

        await client.query(
          `INSERT INTO bookkaro.billing_period_obligations (
             provider_id, agreement_id, plan_version_id, period_key,
             billing_timezone, period_start, period_end, kind, invoice_id
           ) VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, 'COMMISSION', $8)
           ON CONFLICT DO NOTHING`,
          [
            ag.provider_id,
            ag.id,
            ag.plan_version_id,
            dto.periodKey,
            billingTimezone,
            dto.periodStartIso,
            dto.periodEndIso,
            invoiceId,
          ],
        );

        created.push({ providerId: ag.provider_id, invoiceId, reused: false });
      }

      return { periodKey: dto.periodKey, obligations: created };
    });
  }

  async markInvoicePaid(
    principal: AuthenticatedPrincipal,
    invoiceId: string,
    correlationId = 'unknown',
  ) {
    const matchedRole = authorizeOrThrow(principal, 'RECEIPT_RECONCILE');

    return this.db.withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        provider_id: string;
        status: string;
        total_minor: string;
      }>(
        `SELECT id, provider_id, status, total_minor
         FROM bookkaro.provider_invoices
         WHERE id = $1
         FOR UPDATE`,
        [invoiceId],
      );
      if (invRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice not found.' });
      }
      const inv = invRes.rows[0]!;
      if (inv.status === 'PAID') {
        return { invoiceId: inv.id, providerId: inv.provider_id, status: 'PAID', alreadyPaid: true };
      }
      if (inv.status !== 'ISSUED' && inv.status !== 'OVERDUE') {
        throw new ConflictException({
          code: 'INVALID_INVOICE_STATE',
          message: `Cannot mark invoice in ${inv.status} status as PAID.`,
        });
      }

      await client.query(
        `UPDATE bookkaro.provider_invoices
         SET status = 'PAID',
             paid_at = now(),
             paid_by = $2,
             version = version + 1,
             updated_at = now()
         WHERE id = $1`,
        [inv.id, principal.userId],
      );

      await client.query(
        `UPDATE bookkaro.provider_agreements
         SET billing_status = 'ACTIVE',
             updated_at = now()
         WHERE provider_id = $1
           AND status = 'ACTIVE'
           AND billing_status IN ('GRACE_PERIOD', 'PAUSED_OVERDUE')`,
        [inv.provider_id],
      );

      await client.query(
        `INSERT INTO bookkaro.audit_events (
           actor_id, actor_role, provider_id, action, target_type, target_id,
           correlation_id, redacted_before, redacted_after
         ) VALUES ($1, $2, $3, 'INVOICE_MARKED_PAID', 'provider_invoices', $4, $5, $6::jsonb, $7::jsonb)`,
        [
          principal.userId,
          matchedRole,
          inv.provider_id,
          inv.id,
          correlationId,
          JSON.stringify({ status: inv.status }),
          JSON.stringify({ status: 'PAID', billingStatus: 'ACTIVE' }),
        ],
      );

      return { invoiceId: inv.id, providerId: inv.provider_id, status: 'PAID', billingStatus: 'ACTIVE' };
    });
  }

  async issueInvoice(principal: AuthenticatedPrincipal, invoiceId: string, dto: IssueInvoiceDto) {
    authorizeOrThrow(principal, 'INVOICE_ISSUE');

    return this.db.withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        invoice_ref: string;
        provider_id: string;
        agreement_id: string;
        plan_version_id: string;
        kind: string;
        currency: string;
        billing_timezone: string;
        period_start: string;
        period_end: string;
        status: string;
        version: number;
      }>(
        `SELECT id, invoice_ref, provider_id, agreement_id, plan_version_id, kind, currency,
                billing_timezone, period_start, period_end, status, version
         FROM bookkaro.provider_invoices
         WHERE id = $1
         FOR UPDATE`,
        [invoiceId],
      );
      if (invRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice not found.' });
      }
      const inv = invRes.rows[0]!;
      if (inv.version !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Expected invoice version ${String(dto.expectedVersion)}, found ${String(inv.version)}.`,
        });
      }
      if (inv.status !== 'DRAFT') {
        throw new ConflictException({
          code: 'INVALID_INVOICE_STATE',
          message: `Invoice is already ${inv.status}.`,
        });
      }

      // Validate configured operator issuer identity & tax configuration
      const issuerRes = await client.query<{
        id: string;
        legal_name: string;
        trade_name: string;
        registered_address: string;
        tax_registration_id: string | null;
        tax_treatment: string;
        tax_rate_fraction: string | null;
        dispute_window_days: number;
      }>(
        `SELECT id, legal_name, trade_name, registered_address, tax_registration_id,
                tax_treatment, tax_rate_fraction, dispute_window_days
         FROM bookkaro.billing_issuer_configs
         WHERE is_active = true
         LIMIT 1`,
      );
      if (issuerRes.rows.length === 0) {
        throw new ConflictException({
          code: 'ISSUER_CONFIG_MISSING',
          message: 'Active billing_issuer_configs row is required before issuing invoices.',
        });
      }
      const issuer = issuerRes.rows[0]!;
      if (issuer.tax_treatment === 'UNCONFIGURED') {
        throw new ConflictException({
          code: 'TAX_CONFIG_MISSING',
          message:
            'Tax treatment is UNCONFIGURED; issuance blocked while retaining unbilled entries.',
        });
      }

      // Lock assigned lines and compute authoritative subtotal
      const linesRes = await client.query<{
        id: string;
        entry_ref: string;
        line_type: string;
        amount_minor: string;
      }>(
        `SELECT id, entry_ref, line_type, amount_minor
         FROM bookkaro.financial_line_entries
         WHERE assigned_invoice_id = $1
         ORDER BY id ASC
         FOR UPDATE`,
        [invoiceId],
      );
      let subtotalMinor = 0;
      for (const l of linesRes.rows) {
        subtotalMinor += Number(assertSafeMinorAmount(BigInt(l.amount_minor), true));
      }

      const taxMinor =
        issuer.tax_treatment === 'TAXABLE' && issuer.tax_rate_fraction
          ? calculateCommissionMinor(
              Math.max(0, subtotalMinor),
              issuer.tax_rate_fraction,
              'HALF_UP',
            )
          : 0;
      const totalMinor = subtotalMinor + taxMinor;

      const snapshot = {
        invoiceRef: inv.invoice_ref,
        issuer: {
          legalName: issuer.legal_name,
          tradeName: issuer.trade_name,
          registeredAddress: issuer.registered_address,
          taxRegistrationId: issuer.tax_registration_id,
          taxTreatment: issuer.tax_treatment,
          disputeWindowDays: issuer.dispute_window_days,
        },
        periodStart: inv.period_start,
        periodEnd: inv.period_end,
        billingTimezone: inv.billing_timezone,
        subtotalMinor,
        taxMinor,
        totalMinor,
        lines: linesRes.rows,
      };

      const upd = await client.query(
        `UPDATE bookkaro.provider_invoices
         SET status = 'ISSUED',
             issuer_config_id = $2,
             subtotal_minor = $3,
             tax_minor = $4,
             total_minor = $5,
             due_date = COALESCE($6::date, CURRENT_DATE + 7),
             issued_snapshot = $7::jsonb,
             issued_at = now(),
             issued_by = $8,
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING id, invoice_ref, status, subtotal_minor, tax_minor, total_minor, version, issued_at`,
        [
          invoiceId,
          issuer.id,
          subtotalMinor,
          taxMinor,
          totalMinor,
          dto.dueDate ?? null,
          JSON.stringify(snapshot),
          principal.userId,
        ],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'PROVIDER_INVOICE', $2, 'ProviderInvoiceIssued', $3::jsonb)`,
        [
          invoiceId,
          inv.version + 1,
          JSON.stringify({ invoiceId, providerId: inv.provider_id, invoiceRef: inv.invoice_ref }),
        ],
      );

      return upd.rows[0];
    });
  }

  async renderInvoiceDocument(principal: AuthenticatedPrincipal, invoiceId: string) {
    const invRes = await this.db.query<{
      id: string;
      invoice_ref: string;
      provider_id: string;
      status: string;
      currency: string;
      subtotal_minor: string;
      tax_minor: string;
      total_minor: string;
      issued_snapshot: Record<string, unknown> | null;
    }>(
      `SELECT id, invoice_ref, provider_id, status, currency,
              subtotal_minor, tax_minor, total_minor, issued_snapshot
       FROM bookkaro.provider_invoices
       WHERE id = $1`,
      [invoiceId],
    );
    if (invRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice not found.' });
    }
    const inv = invRes.rows[0]!;
    authorizeOrThrow(principal, 'INVOICE_READ', { providerId: inv.provider_id });

    const label = inv.status === 'ISSUED' ? 'TAX INVOICE / STATEMENT' : 'DRAFT / NON-TAX PREVIEW';
    const snapshot = inv.issued_snapshot ?? {
      invoiceRef: inv.invoice_ref,
      subtotalMinor: Number(inv.subtotal_minor),
      taxMinor: Number(inv.tax_minor),
      totalMinor: Number(inv.total_minor),
    };

    return {
      invoiceId: inv.id,
      invoiceRef: inv.invoice_ref,
      status: inv.status,
      documentLabel: label,
      snapshot,
      renderedText: `${label} | ${inv.invoice_ref} | Total: INR ${inv.total_minor} paise`,
    };
  }

  async recordReceipt(principal: AuthenticatedPrincipal, dto: RecordReceiptDto) {
    authorizeOrThrow(principal, 'RECEIPT_RECONCILE');
    assertSafeMinorAmount(dto.amountMinor, false);
    if (dto.amountMinor <= 0) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Receipt amountMinor must be positive.',
      });
    }

    return this.db.withTransaction(async (client) => {
      const existing = await client.query<{
        id: string;
        provider_id: string;
        currency: string;
        amount_minor: string;
      }>(
        `SELECT id, provider_id, currency, amount_minor
         FROM bookkaro.provider_receipts
         WHERE payment_source = $1 AND external_reference = $2
         FOR UPDATE`,
        [dto.paymentSource, dto.externalReference.trim()],
      );

      if (existing.rows.length > 0) {
        const ex = existing.rows[0]!;
        if (
          ex.provider_id !== dto.providerId ||
          ex.currency !== dto.currency ||
          Number(ex.amount_minor) !== dto.amountMinor
        ) {
          throw new ConflictException({
            code: 'RECEIPT_REFERENCE_CONFLICT',
            message:
              'External payment reference already exists with different provider, currency, or amount.',
          });
        }
        return ex;
      }

      const receiptRef = `RCPT-${randomBytes(5).toString('hex').toUpperCase()}`;
      const ins = await client.query(
        `INSERT INTO bookkaro.provider_receipts (
           receipt_ref, provider_id, payment_source, external_reference, currency,
           amount_minor, received_at, recorded_by, verified_by, verified_at,
           evidence_object_key, reconciliation_state
         ) VALUES ($1, $2, $3, $4, 'INR', $5, $6::timestamptz, $7, $7, now(), $8, 'VERIFIED')
         RETURNING id, receipt_ref, provider_id, amount_minor, reconciliation_state, version`,
        [
          receiptRef,
          dto.providerId,
          dto.paymentSource,
          dto.externalReference.trim(),
          dto.amountMinor,
          dto.receivedAtIso,
          principal.userId,
          dto.evidenceObjectKey ?? null,
        ],
      );
      return ins.rows[0];
    });
  }

  async allocateReceipt(
    principal: AuthenticatedPrincipal,
    receiptId: string,
    dto: AllocateReceiptDto,
    idempotencyKey: string,
  ) {
    authorizeOrThrow(principal, 'RECEIPT_RECONCILE');
    if (!dto.allocations?.length) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'At least one allocation target is required.',
      });
    }

    const sortedTargets = [...dto.allocations].sort((a, b) =>
      a.invoiceId.localeCompare(b.invoiceId),
    );

    return this.db.withTransaction(async (client) => {
      const rcptRes = await client.query<{
        id: string;
        provider_id: string;
        currency: string;
        amount_minor: string;
        reconciliation_state: string;
      }>(
        `SELECT id, provider_id, currency, amount_minor, reconciliation_state
         FROM bookkaro.provider_receipts
         WHERE id = $1
         FOR UPDATE`,
        [receiptId],
      );
      if (rcptRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Receipt not found.' });
      }
      const rcpt = rcptRes.rows[0]!;
      if (
        rcpt.reconciliation_state === 'REPORTED' ||
        rcpt.reconciliation_state === 'DISPUTED_CONFLICT'
      ) {
        throw new ConflictException({
          code: 'RECEIPT_NOT_VERIFIED',
          message: `Receipt in state ${rcpt.reconciliation_state} cannot be allocated.`,
        });
      }

      const spentRes = await client.query<{ net_allocated: string }>(
        `SELECT COALESCE(SUM(allocated_minor), 0) AS net_allocated
         FROM bookkaro.receipt_allocations
         WHERE receipt_id = $1`,
        [receiptId],
      );
      let availableMinor = Number(rcpt.amount_minor) - Number(spentRes.rows[0]?.net_allocated ?? 0);

      for (const target of sortedTargets) {
        assertSafeMinorAmount(target.allocatedMinor, false);
        if (target.allocatedMinor <= 0) {
          throw new BadRequestException({
            code: 'VALIDATION_FAILED',
            message: 'Allocated amount must be positive.',
          });
        }
        if (target.allocatedMinor > availableMinor) {
          throw new ConflictException({
            code: 'INSUFFICIENT_RECEIPT_FUNDS',
            message: 'Total allocation exceeds verified available receipt funds.',
          });
        }

        const invRes = await client.query<{
          id: string;
          provider_id: string;
          total_minor: string;
          status: string;
        }>(
          `SELECT id, provider_id, total_minor, status
           FROM bookkaro.provider_invoices
           WHERE id = $1
           FOR UPDATE`,
          [target.invoiceId],
        );
        if (invRes.rows.length === 0) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice not found.' });
        }
        const inv = invRes.rows[0]!;
        if (inv.provider_id !== rcpt.provider_id) {
          throw new ConflictException({
            code: 'PROVIDER_MISMATCH',
            message: 'Receipt and invoice must belong to the same provider.',
          });
        }

        const paidRes = await client.query<{ net_paid: string }>(
          `SELECT COALESCE(SUM(allocated_minor), 0) AS net_paid
           FROM bookkaro.receipt_allocations
           WHERE invoice_id = $1`,
          [inv.id],
        );
        const outstanding = Number(inv.total_minor) - Number(paidRes.rows[0]?.net_paid ?? 0);
        if (target.allocatedMinor > outstanding) {
          throw new ConflictException({
            code: 'INVOICE_OVERSETTLEMENT_FORBIDDEN',
            message: 'Allocation exceeds remaining invoice balance.',
          });
        }

        await client.query(
          `INSERT INTO bookkaro.receipt_allocations (
             receipt_id, invoice_id, provider_id, currency, allocated_minor,
             allocation_kind, operation_key, actor_id, reason
           ) VALUES ($1, $2, $3, 'INR', $4, 'ALLOCATION', $5, $6, $7)
           ON CONFLICT (operation_key) DO NOTHING`,
          [
            receiptId,
            inv.id,
            rcpt.provider_id,
            target.allocatedMinor,
            `${idempotencyKey}:${inv.id}`,
            principal.userId,
            dto.reason ?? null,
          ],
        );
        availableMinor -= target.allocatedMinor;
      }

      const nextState = availableMinor === 0 ? 'FULLY_ALLOCATED' : 'PARTIALLY_ALLOCATED';
      await client.query(
        `UPDATE bookkaro.provider_receipts
         SET reconciliation_state = $2, version = version + 1, updated_at = now()
         WHERE id = $1`,
        [receiptId, nextState],
      );

      return { receiptId, reconciliationState: nextState, unappliedMinor: availableMinor };
    });
  }

  async reverseAllocation(
    principal: AuthenticatedPrincipal,
    allocationId: string,
    dto: ReverseAllocationDto,
    idempotencyKey: string,
  ) {
    authorizeOrThrow(principal, 'RECEIPT_RECONCILE');
    if (!dto.reason?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'reason is required.' });
    }

    return this.db.withTransaction(async (client) => {
      const origRes = await client.query<{
        id: string;
        receipt_id: string;
        invoice_id: string;
        provider_id: string;
        allocated_minor: string;
      }>(
        `SELECT id, receipt_id, invoice_id, provider_id, allocated_minor
         FROM bookkaro.receipt_allocations
         WHERE id = $1
         FOR UPDATE`,
        [allocationId],
      );
      if (origRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Allocation not found.' });
      }
      const orig = origRes.rows[0]!;
      const revAmount = -Number(orig.allocated_minor);

      const ins = await client.query(
        `INSERT INTO bookkaro.receipt_allocations (
           receipt_id, invoice_id, provider_id, currency, allocated_minor,
           allocation_kind, reversed_allocation_id, operation_key, actor_id, reason
         ) VALUES ($1, $2, $3, 'INR', $4, 'REVERSAL', $5, $6, $7, $8)
         ON CONFLICT (operation_key) DO NOTHING
         RETURNING id, receipt_id, invoice_id, allocated_minor, allocation_kind`,
        [
          orig.receipt_id,
          orig.invoice_id,
          orig.provider_id,
          revAmount,
          orig.id,
          `rev:${idempotencyKey}:${orig.id}`,
          principal.userId,
          dto.reason.trim(),
        ],
      );
      return ins.rows[0] ?? { allocationId, alreadyReversed: true };
    });
  }

  async requestAdjustment(
    principal: AuthenticatedPrincipal,
    dto: RequestAdjustmentDto,
    idempotencyKey: string,
  ) {
    authorizeOrThrow(principal, 'ADJUSTMENT_REQUEST');
    assertSafeMinorAmount(Math.abs(dto.amountMinor), false);

    const adjustmentRef = `ADJ-${randomBytes(4).toString('hex').toUpperCase()}`;
    const res = await this.db.query(
      `INSERT INTO bookkaro.financial_adjustments (
         adjustment_ref, provider_id, invoice_id, original_entry_id, ticket_id,
         adjustment_type, currency, amount_minor, reason, status, requested_by, operation_key
       ) VALUES ($1, $2, $3, $4, $5, $6, 'INR', $7, $8, 'REQUESTED', $9, $10)
       ON CONFLICT (operation_key) DO NOTHING
       RETURNING id, adjustment_ref, status, amount_minor`,
      [
        adjustmentRef,
        dto.providerId,
        dto.invoiceId ?? null,
        dto.originalEntryId ?? null,
        dto.ticketId ?? null,
        dto.adjustmentType,
        dto.amountMinor,
        dto.reason.trim(),
        principal.userId,
        idempotencyKey,
      ],
    );
    return res.rows[0] ?? { operationKey: idempotencyKey, status: 'REQUESTED' };
  }

  async approveAndPostAdjustment(
    principal: AuthenticatedPrincipal,
    adjustmentId: string,
    expectedVersion: number,
  ) {
    authorizeOrThrow(principal, 'ADJUSTMENT_APPROVE_POST');

    return this.db.withTransaction(async (client) => {
      const adjRes = await client.query<{
        id: string;
        adjustment_ref: string;
        provider_id: string;
        invoice_id: string | null;
        original_entry_id: string | null;
        adjustment_type: 'DEBIT_ADJUSTMENT' | 'CREDIT_ADJUSTMENT' | 'REVERSAL';
        amount_minor: string;
        status: string;
        version: number;
      }>(
        `SELECT id, adjustment_ref, provider_id, invoice_id, original_entry_id,
                adjustment_type, amount_minor, status, version
         FROM bookkaro.financial_adjustments
         WHERE id = $1
         FOR UPDATE`,
        [adjustmentId],
      );
      if (adjRes.rows.length === 0) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Adjustment not found.' });
      }
      const adj = adjRes.rows[0]!;
      if (adj.version !== expectedVersion) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: `Expected adjustment version ${String(expectedVersion)}, found ${String(adj.version)}.`,
        });
      }
      if (adj.status !== 'REQUESTED') {
        throw new ConflictException({
          code: 'INVALID_ADJUSTMENT_STATE',
          message: `Adjustment is already ${adj.status}.`,
        });
      }

      // Enforce reversal / credit bounds against original entry
      if (
        adj.original_entry_id &&
        (adj.adjustment_type === 'REVERSAL' || adj.adjustment_type === 'CREDIT_ADJUSTMENT')
      ) {
        const origRes = await client.query<{
          amount_minor: string;
          agreement_id: string;
          plan_version_id: string;
        }>(
          `SELECT amount_minor, agreement_id, plan_version_id
           FROM bookkaro.financial_line_entries
           WHERE id = $1
           FOR SHARE`,
          [adj.original_entry_id],
        );
        if (origRes.rows.length === 0) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Original entry not found.' });
        }
        const origAmount = Number(origRes.rows[0]!.amount_minor);
        const priorCreditsRes = await client.query<{ total_credit: string }>(
          `SELECT COALESCE(SUM(ABS(amount_minor)), 0) AS total_credit
           FROM bookkaro.financial_line_entries
           WHERE original_entry_id = $1 AND amount_minor < 0`,
          [adj.original_entry_id],
        );
        const priorCredits = Number(priorCreditsRes.rows[0]?.total_credit ?? 0);
        const proposedAbs = Math.abs(Number(adj.amount_minor));
        if (priorCredits + proposedAbs > origAmount) {
          throw new ConflictException({
            code: 'ADJUSTMENT_EXCEEDS_ORIGINAL',
            message: 'Total credits/reversals cannot exceed the original financial entry amount.',
          });
        }
      }

      const signedAmount =
        adj.adjustment_type === 'DEBIT_ADJUSTMENT'
          ? Math.abs(Number(adj.amount_minor))
          : -Math.abs(Number(adj.amount_minor));

      // Resolve agreement/plan reference from original entry or active agreement
      const refRes = await client.query<{ agreement_id: string; plan_version_id: string }>(
        `SELECT agreement_id, plan_version_id
         FROM bookkaro.provider_invoices
         WHERE id = $1
         UNION ALL
         SELECT id AS agreement_id, plan_version_id
         FROM bookkaro.provider_agreements
         WHERE provider_id = $2
         LIMIT 1`,
        [adj.invoice_id, adj.provider_id],
      );
      if (refRes.rows.length === 0) {
        throw new ConflictException({
          code: 'MISSING_AGREEMENT_REF',
          message: 'Cannot post adjustment without an agreement reference.',
        });
      }

      const entryRef = `FLE-ADJ-${randomBytes(4).toString('hex').toUpperCase()}`;
      const fleIns = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.financial_line_entries (
           entry_ref, provider_id, currency, line_type, amount_minor,
           agreement_id, plan_version_id, source_operation_key, original_entry_id, actor_id
         ) VALUES ($1, $2, 'INR', $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          entryRef,
          adj.provider_id,
          adj.adjustment_type,
          signedAmount,
          refRes.rows[0]!.agreement_id,
          refRes.rows[0]!.plan_version_id,
          `adj:${adj.id}`,
          adj.original_entry_id,
          principal.userId,
        ],
      );

      await client.query(
        `UPDATE bookkaro.financial_adjustments
         SET status = 'APPROVED_POSTED', approved_by = $2, posted_entry_id = $3,
             version = version + 1, updated_at = now()
         WHERE id = $1`,
        [adj.id, principal.userId, fleIns.rows[0]!.id],
      );

      return {
        adjustmentId: adj.id,
        status: 'APPROVED_POSTED',
        postedEntryId: fleIns.rows[0]!.id,
        signedAmountMinor: signedAmount,
      };
    });
  }

  async openBillingDispute(
    principal: AuthenticatedPrincipal,
    providerId: string,
    dto: OpenBillingDisputeDto,
  ) {
    authorizeOrThrow(principal, 'BILLING_DISPUTE_CREATE', { providerId });

    const invRes = await this.db.query<{
      id: string;
      provider_id: string;
      issued_at: string | null;
    }>(
      `SELECT id, provider_id, issued_at
       FROM bookkaro.provider_invoices
       WHERE id = $1 AND provider_id = $2`,
      [dto.invoiceId, providerId],
    );
    if (invRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice not found.' });
    }

    const disputeRef = `BDSP-${randomBytes(4).toString('hex').toUpperCase()}`;
    const ins = await this.db.query(
      `INSERT INTO bookkaro.billing_disputes (
         dispute_ref, provider_id, invoice_id, entry_id, opened_by,
         reason, within_contractual_window, status
       ) VALUES ($1, $2, $3, $4, $5, $6, true, 'OPEN')
       RETURNING id, dispute_ref, status, within_contractual_window, created_at`,
      [
        disputeRef,
        providerId,
        dto.invoiceId,
        dto.entryId ?? null,
        principal.userId,
        dto.reason.trim(),
      ],
    );
    return ins.rows[0];
  }

  async getFinanceSummaryReport(principal: AuthenticatedPrincipal, providerId?: string) {
    if (providerId) {
      authorizeOrThrow(principal, 'FINANCE_REPORT_READ', { providerId });
    } else {
      authorizeOrThrow(principal, 'FINANCE_REPORT_READ');
    }

    const summary = computeInvoiceBalanceSummary({
      subtotalMinor: 0,
      taxMinor: 0,
      debitAdjustmentMinor: 0,
      creditAdjustmentMinor: 0,
      allocatedReceiptMinor: 0,
    });

    const res = await this.db.query<{
      accrued_minor: string;
      invoiced_minor: string;
      collected_minor: string;
      open_exceptions: string;
    }>(
      `SELECT
         COALESCE((SELECT SUM(amount_minor) FROM bookkaro.financial_line_entries WHERE ($1::uuid IS NULL OR provider_id = $1::uuid) AND line_type IN ('COMMISSION_ACCRUAL','SUBSCRIPTION_CHARGE')), 0) AS accrued_minor,
         COALESCE((SELECT SUM(total_minor) FROM bookkaro.provider_invoices WHERE ($1::uuid IS NULL OR provider_id = $1::uuid) AND status = 'ISSUED'), 0) AS invoiced_minor,
         COALESCE((SELECT SUM(allocated_minor) FROM bookkaro.receipt_allocations WHERE ($1::uuid IS NULL OR provider_id = $1::uuid)), 0) AS collected_minor,
         COALESCE((SELECT COUNT(*) FROM bookkaro.billing_exceptions WHERE ($1::uuid IS NULL OR provider_id = $1::uuid) AND status = 'OPEN'), 0) AS open_exceptions`,
      [providerId ?? null],
    );

    const row = res.rows[0];
    return {
      currency: 'INR' as const,
      timezone: 'Asia/Kolkata',
      generatedAtUtc: new Date().toISOString(),
      accruedMinor: Number(row?.accrued_minor ?? summary.subtotalMinor),
      invoicedMinor: Number(row?.invoiced_minor ?? 0),
      collectedMinor: Number(row?.collected_minor ?? 0),
      openExceptionsCount: Number(row?.open_exceptions ?? 0),
      note: 'Accrued, invoiced, and collected are distinct reconciliation stages and must not be summed together.',
    };
  }

  formatFinanceReportCsv(
    rows: Array<{
      providerName: string;
      invoiceRef: string;
      periodKey: string;
      amountMinor: number;
      creditMinor: number;
    }>,
  ): string {
    const header = 'provider_name,invoice_ref,period_key,amount_minor,credit_minor';
    const body = rows.map((r) =>
      [
        sanitizeCsvTextCell(r.providerName),
        sanitizeCsvTextCell(r.invoiceRef),
        sanitizeCsvTextCell(r.periodKey),
        formatCsvNumericCell(r.amountMinor),
        formatCsvNumericCell(r.creditMinor),
      ].join(','),
    );
    return [header, ...body].join('\n');
  }
}
