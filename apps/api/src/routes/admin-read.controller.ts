import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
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

@Controller('ops')
@UseGuards(SupabaseAuthGuard)
export class AdminReadController {
  constructor(private readonly db: DatabaseService) {}

  private assertPlatformMfa(req: RequestWithPrincipal) {
    const principal = req.principal!;
    if (!principal.platformRoles.length) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Platform operations role is required.',
      });
    }
    if (principal.aal !== 'aal2') {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Platform admin MFA (aal2) is required.',
      });
    }
    return principal;
  }

  @Get('providers')
  async listProviders(
    @Req() req: RequestWithPrincipal,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'PROVIDER_READ');

    const res = await this.db.query(
      `SELECT id, provider_ref, legal_name, trade_name, status, verification_status,
              version, created_at, updated_at
       FROM bookkaro.providers
       WHERE ($1::text IS NULL OR status = $1 OR verification_status = $1)
         AND ($2::text IS NULL OR legal_name ILIKE '%' || $2 || '%' OR provider_ref ILIKE '%' || $2 || '%')
       ORDER BY updated_at DESC
       LIMIT 100`,
      [status?.trim() || null, q?.trim() || null],
    );
    return { providers: res.rows };
  }

  @Get('providers/:providerId/documents')
  async listProviderDocuments(
    @Req() req: RequestWithPrincipal,
    @Param('providerId', ParseUUIDPipe) providerId: string,
  ) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'DOCUMENT_DOWNLOAD', { providerId });

    const res = await this.db.query(
      `SELECT id, provider_id, branch_id, document_type, mime_type, size_bytes,
              upload_status, review_status, review_reason, expires_on, created_at
       FROM bookkaro.provider_documents
       WHERE provider_id = $1
       ORDER BY created_at DESC`,
      [providerId],
    );
    return { documents: res.rows };
  }

  @Get('crm/leads')
  async listCrmLeads(@Req() req: RequestWithPrincipal, @Query('stage') stage?: string) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'CRM_LEAD_READ');

    const res = await this.db.query(
      `SELECT id, lead_ref, business_name, category_code, contact_name, contact_phone,
              city, stage, converted_provider_id, version, created_at, updated_at
       FROM bookkaro.crm_leads
       WHERE ($1::text IS NULL OR stage = $1)
       ORDER BY updated_at DESC
       LIMIT 100`,
      [stage?.trim() || null],
    );
    return { leads: res.rows };
  }

  @Get('config/locations')
  async listLocations(@Req() req: RequestWithPrincipal) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'CONFIG_MANAGE');

    const res = await this.db.query(
      `SELECT id, city_name, state_name, country_code, enabled, version, updated_at
       FROM bookkaro.supported_locations
       ORDER BY city_name ASC`,
    );
    return { locations: res.rows };
  }

  @Get('config/categories')
  async listCategories(@Req() req: RequestWithPrincipal) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'CONFIG_MANAGE');

    const res = await this.db.query(
      `SELECT id, category_code, display_name, launch_enabled, version
       FROM bookkaro.category_versions
       ORDER BY category_code ASC`,
    );
    return { categories: res.rows };
  }

  @Get('bookings')
  async listAllBookings(
    @Req() req: RequestWithPrincipal,
    @Query('state') state?: string,
    @Query('categoryCode') categoryCode?: string,
  ) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'ANALYTICS_READ');

    const res = await this.db.query(
      `SELECT b.id, b.booking_ref, b.provider_id, b.branch_id, b.category_code, b.state,
              b.starts_at, b.ends_at, b.response_deadline, b.timezone_snapshot,
              b.price_snapshot, b.version, b.created_at,
              p.legal_name AS provider_name,
              br.branch_name
       FROM bookkaro.bookings b
       JOIN bookkaro.providers p ON p.id = b.provider_id
       JOIN bookkaro.branches br ON br.id = b.branch_id
       WHERE ($1::text IS NULL OR b.state = $1)
         AND ($2::text IS NULL OR b.category_code = $2)
       ORDER BY b.created_at DESC
       LIMIT 100`,
      [state?.trim() || null, categoryCode?.trim() || null],
    );
    return { bookings: res.rows };
  }

  @Get('tickets')
  async listTickets(@Req() req: RequestWithPrincipal, @Query('status') status?: string) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'TICKET_REVIEW');

    const res = await this.db.query(
      `SELECT id, ticket_ref, booking_id, provider_id, issue_category, status,
              resolution_code, version, created_at, updated_at
       FROM bookkaro.support_tickets
       WHERE ($1::text IS NULL OR status = $1)
       ORDER BY updated_at DESC
       LIMIT 100`,
      [status?.trim() || null],
    );
    return { tickets: res.rows };
  }

  @Get('finance/overview')
  async getFinanceOverview(@Req() req: RequestWithPrincipal) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'FINANCE_REPORT_READ');

    const [plans, agreements, invoices, receipts, issuer] = await Promise.all([
      this.db.query(
        `SELECT id, plan_code, version, mode, currency, status, created_at
         FROM bookkaro.commercial_plan_versions
         ORDER BY created_at DESC LIMIT 50`,
      ),
      this.db.query(
        `SELECT pa.id, pa.provider_id, p.legal_name AS provider_name,
                pa.plan_version_id, pa.rate_fraction, pa.subscription_minor,
                pa.model_type, pa.subscription_tier, pa.monthly_fee_minor,
                pa.commission_rate_bps, pa.billing_status,
                pa.status, pa.version, pa.created_at
         FROM bookkaro.provider_agreements pa
         JOIN bookkaro.providers p ON p.id = pa.provider_id
         ORDER BY pa.created_at DESC LIMIT 50`,
      ),
      this.db.query(
        `SELECT pi.id, pi.invoice_ref, pi.provider_id, p.legal_name AS provider_name,
                pi.kind, pi.total_minor, pi.currency, pi.status, pi.version, pi.due_at, pi.created_at
         FROM bookkaro.provider_invoices pi
         JOIN bookkaro.providers p ON p.id = pi.provider_id
         ORDER BY pi.created_at DESC LIMIT 50`,
      ),
      this.db.query(
        `SELECT pr.id, pr.provider_id, pr.external_reference, pr.amount_minor,
                pr.currency, pr.reconciliation_state, pr.received_at
         FROM bookkaro.provider_receipts pr
         ORDER BY pr.received_at DESC LIMIT 50`,
      ),
      this.db.query(
        `SELECT id, legal_name, tax_treatment, gstin, active, updated_at
         FROM bookkaro.billing_issuer_configs
         WHERE active = true
         ORDER BY updated_at DESC LIMIT 1`,
      ),
    ]);

    return {
      plans: plans.rows,
      agreements: agreements.rows,
      invoices: invoices.rows,
      receipts: receipts.rows,
      issuerConfig: issuer.rows[0] ?? null,
    };
  }

  @Get('content')
  async listEditorialContent(@Req() req: RequestWithPrincipal) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'CONTENT_MANAGE');

    const res = await this.db.query(
      `SELECT id, slug, content_type, title, locale, status, version, published_at, updated_at
       FROM bookkaro.editorial_content
       ORDER BY updated_at DESC
       LIMIT 100`,
    );
    return { items: res.rows };
  }

  @Get('offboarding')
  async listOffboardingCases(@Req() req: RequestWithPrincipal) {
    const principal = this.assertPlatformMfa(req);
    authorizeOrThrow(principal, 'PROVIDER_OFFBOARD');

    const res = await this.db.query(
      `SELECT id, provider_id, status, reason, version, created_at, finalized_at
       FROM bookkaro.provider_offboarding_cases
       ORDER BY created_at DESC
       LIMIT 50`,
    );
    return { cases: res.rows };
  }
}
