import {
  Controller,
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

@Controller()
@UseGuards(SupabaseAuthGuard)
export class ProviderReadController {
  constructor(private readonly db: DatabaseService) {}

  @Get('providers/:providerId/branches/:branchId/catalogue')
  async getBranchCatalogue(
    @Req() req: RequestWithPrincipal,
    @Param('providerId', ParseUUIDPipe) providerId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'BRANCH_READ', { providerId, branchId });

    const [
      policies,
      roomTypes,
      ratePlans,
      hotelStock,
      tables,
      sessions,
      services,
      staff,
      calendarRules,
    ] = await Promise.all([
      this.db.query(
        `SELECT id, category_code, version, status, created_at
         FROM bookkaro.policy_versions
         WHERE provider_id = $1
         ORDER BY created_at DESC LIMIT 30`,
        [providerId],
      ),
      this.db.query(
        `SELECT id, name, max_adults, max_children, status, version
         FROM bookkaro.hotel_room_types
         WHERE provider_id = $1 AND branch_id = $2
         ORDER BY created_at DESC`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT id, room_type_id, version, nightly_rate_minor, currency, status
         FROM bookkaro.hotel_rate_plan_versions
         WHERE provider_id = $1 AND branch_id = $2
         ORDER BY created_at DESC LIMIT 30`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT room_type_id, stay_date, total_units, allocated_units, version
         FROM bookkaro.hotel_nightly_inventory
         WHERE provider_id = $1 AND branch_id = $2 AND stay_date >= CURRENT_DATE
         ORDER BY stay_date ASC LIMIT 60`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT id, table_code, label, seating_capacity, seating_zone, status, version
         FROM bookkaro.restaurant_tables
         WHERE provider_id = $1 AND branch_id = $2
         ORDER BY table_code ASC`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT id, label, window_start, window_end, duration_minutes, turnover_minutes,
                min_party_size, max_party_size, reservation_charge_minor, status
         FROM bookkaro.restaurant_session_rules
         WHERE provider_id = $1 AND branch_id = $2
         ORDER BY created_at DESC`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT id, title, duration_minutes, buffer_before_minutes, buffer_after_minutes,
                price_minor, price_kind, status, version
         FROM bookkaro.services
         WHERE provider_id = $1 AND branch_id = $2
         ORDER BY created_at DESC`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT id, label, kind, status
         FROM bookkaro.capacity_units
         WHERE provider_id = $1 AND branch_id = $2 AND kind = 'STAFF'
         ORDER BY label ASC`,
        [providerId, branchId],
      ),
      this.db.query(
        `SELECT id, capacity_unit_id, rule_kind, exception_date, local_start, local_end, reason
         FROM bookkaro.calendar_rules
         WHERE provider_id = $1 AND branch_id = $2
         ORDER BY created_at DESC LIMIT 40`,
        [providerId, branchId],
      ),
    ]);

    return {
      policies: policies.rows,
      hotelRoomTypes: roomTypes.rows,
      hotelRatePlans: ratePlans.rows,
      hotelStock: hotelStock.rows,
      restaurantTables: tables.rows,
      restaurantSessions: sessions.rows,
      salonServices: services.rows,
      salonStaff: staff.rows,
      calendarRules: calendarRules.rows,
    };
  }

  @Get('providers/:providerId/documents')
  async listOwnProviderDocuments(
    @Req() req: RequestWithPrincipal,
    @Param('providerId', ParseUUIDPipe) providerId: string,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'PROVIDER_READ', { providerId });

    const res = await this.db.query(
      `SELECT id, document_type, mime_type, size_bytes, upload_status, review_status,
              review_reason, expires_on, created_at
       FROM bookkaro.provider_documents
       WHERE provider_id = $1
       ORDER BY created_at DESC`,
      [providerId],
    );
    return { documents: res.rows };
  }

  @Get('providers/:providerId/invoices')
  async listProviderInvoices(
    @Req() req: RequestWithPrincipal,
    @Param('providerId', ParseUUIDPipe) providerId: string,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'INVOICE_READ', { providerId });

    const [invoices, agreements, ledgerEntries] = await Promise.all([
      this.db.query(
        `SELECT id, invoice_ref, kind, total_minor, currency, status, due_at, paid_at, version, created_at
         FROM bookkaro.provider_invoices
         WHERE provider_id = $1
         ORDER BY created_at DESC LIMIT 50`,
        [providerId],
      ),
      this.db.query(
        `SELECT id, plan_version_id, rate_fraction, subscription_minor,
                model_type, subscription_tier, monthly_fee_minor,
                commission_rate_bps, onboarding_fee_minor, billing_status, grace_period_days,
                status, version, created_at
         FROM bookkaro.provider_agreements
         WHERE provider_id = $1
         ORDER BY created_at DESC LIMIT 10`,
        [providerId],
      ),
      this.db.query(
        `SELECT id, entry_ref, line_type, amount_minor, booking_id, eligible_base_minor,
                rate_fraction, period_key, assigned_invoice_id, created_at
         FROM bookkaro.financial_line_entries
         WHERE provider_id = $1
         ORDER BY created_at DESC LIMIT 100`,
        [providerId],
      ),
    ]);

    return {
      invoices: invoices.rows,
      agreements: agreements.rows,
      ledgerEntries: ledgerEntries.rows,
    };
  }

  @Get('tickets')
  async listScopedTickets(
    @Req() req: RequestWithPrincipal,
    @Query('providerId') providerId?: string,
  ) {
    const principal = req.principal!;
    if (providerId) {
      authorizeOrThrow(principal, 'PROVIDER_READ', { providerId });
      const res = await this.db.query(
        `SELECT id, ticket_ref, booking_id, provider_id, issue_category, status,
                resolution_code, version, created_at
         FROM bookkaro.support_tickets
         WHERE provider_id = $1
         ORDER BY created_at DESC LIMIT 50`,
        [providerId],
      );
      return { tickets: res.rows };
    }

    const res = await this.db.query(
      `SELECT id, ticket_ref, booking_id, provider_id, issue_category, status,
              resolution_code, version, created_at
       FROM bookkaro.support_tickets
       WHERE requester_id = $1
       ORDER BY created_at DESC LIMIT 50`,
      [principal.userId],
    );
    return { tickets: res.rows };
  }
}
