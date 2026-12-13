import { randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatCsvNumericCell,
  sanitizeCsvTextCell,
  type AuthenticatedPrincipal,
  type CreateExportJobDto,
} from '@bookkaro/contracts';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

export interface MetricResult<T> {
  status: 'AVAILABLE' | 'UNAVAILABLE';
  value: T | null;
  reason?: string;
}

@Injectable()
export class AnalyticsExportService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Authoritative read-model metrics. Never fabricates zero when historical telemetry is missing,
   * never multiplies booking counts via allocation/history joins, and counts acceptance from
   * committed booking_events history rather than current_state = 'CONFIRMED'.
   */
  async getOperationalMetrics(
    principal: AuthenticatedPrincipal,
    filters: { providerId?: string; branchId?: string; categoryCode?: string },
  ) {
    if (filters.providerId) {
      authorizeOrThrow(principal, 'ANALYTICS_READ', {
        providerId: filters.providerId,
        branchId: filters.branchId ?? null,
      });
    } else {
      authorizeOrThrow(principal, 'ANALYTICS_READ');
    }

    const res = await this.db.query<{
      total_requests: string;
      accepted_ever: string;
      completed_count: string;
      cancelled_count: string;
      no_show_count: string;
      telemetry_sessions: string;
    }>(
      `SELECT
         COUNT(DISTINCT b.id) AS total_requests,
         COUNT(DISTINCT b.id) FILTER (
           WHERE EXISTS (
             SELECT 1 FROM bookkaro.booking_events be
             WHERE be.booking_id = b.id AND be.event_type = 'BookingConfirmed'
           )
         ) AS accepted_ever,
         COUNT(DISTINCT b.id) FILTER (WHERE b.state = 'COMPLETED') AS completed_count,
         COUNT(DISTINCT b.id) FILTER (WHERE b.state = 'CANCELLED') AS cancelled_count,
         COUNT(DISTINCT b.id) FILTER (WHERE b.state = 'NO_SHOW') AS no_show_count,
         (SELECT COUNT(*) FROM bookkaro.search_session_telemetry WHERE is_synthetic = false) AS telemetry_sessions
       FROM bookkaro.bookings b
       WHERE ($1::uuid IS NULL OR b.provider_id = $1::uuid)
         AND ($2::uuid IS NULL OR b.branch_id = $2::uuid)
         AND ($3::text IS NULL OR b.category_code = $3::text)`,
      [filters.providerId ?? null, filters.branchId ?? null, filters.categoryCode ?? null],
    );

    const row = res.rows[0];
    const totalRequests = Number(row?.total_requests ?? 0);
    const acceptedEver = Number(row?.accepted_ever ?? 0);
    const telemetrySessions = Number(row?.telemetry_sessions ?? 0);

    const searchToRequestConversion: MetricResult<number> =
      telemetrySessions === 0
        ? {
            status: 'UNAVAILABLE',
            value: null,
            reason: 'No non-synthetic search session telemetry recorded yet.',
          }
        : {
            status: 'AVAILABLE',
            value: Number(((totalRequests / telemetrySessions) * 100).toFixed(2)),
          };

    const requestAcceptanceRate: MetricResult<number> =
      totalRequests === 0
        ? { status: 'UNAVAILABLE', value: null, reason: 'Zero-denominator request cohort.' }
        : {
            status: 'AVAILABLE',
            value: Number(((acceptedEver / totalRequests) * 100).toFixed(2)),
          };

    return {
      asOfUtc: new Date().toISOString(),
      timezone: 'Asia/Kolkata',
      totalRequests,
      acceptedEver,
      completedCount: Number(row?.completed_count ?? 0),
      cancelledCount: Number(row?.cancelled_count ?? 0),
      noShowCount: Number(row?.no_show_count ?? 0),
      searchToRequestConversion,
      requestAcceptanceRate,
    };
  }

  async createExportJob(principal: AuthenticatedPrincipal, dto: CreateExportJobDto) {
    if (dto.providerId) {
      authorizeOrThrow(principal, 'EXPORT_CREATE', {
        providerId: dto.providerId,
        branchId: dto.branchId ?? null,
      });
    } else {
      authorizeOrThrow(principal, 'EXPORT_CREATE');
    }

    const exportRef = `EXP-${randomBytes(4).toString('hex').toUpperCase()}`;
    const res = await this.db.query(
      `INSERT INTO bookkaro.export_jobs (
         export_ref, requested_by, provider_id, branch_id, report_kind,
         filters_json, cutoff_at, status, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, now(), 'READY', now() + interval '1 hour')
       RETURNING id, export_ref, report_kind, cutoff_at, status, expires_at`,
      [
        exportRef,
        principal.userId,
        dto.providerId ?? null,
        dto.branchId ?? null,
        dto.reportKind,
        JSON.stringify(dto.filters ?? {}),
      ],
    );
    return res.rows[0];
  }

  async downloadExport(principal: AuthenticatedPrincipal, exportId: string) {
    const jobRes = await this.db.query<{
      id: string;
      export_ref: string;
      requested_by: string;
      provider_id: string | null;
      branch_id: string | null;
      report_kind: string;
      cutoff_at: string;
      expires_at: string;
    }>(
      `SELECT id, export_ref, requested_by, provider_id, branch_id, report_kind, cutoff_at, expires_at
       FROM bookkaro.export_jobs
       WHERE id = $1`,
      [exportId],
    );
    if (jobRes.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Export job not found.' });
    }
    const job = jobRes.rows[0]!;

    // Reauthorize at download time so revoked permissions block access
    if (job.provider_id) {
      authorizeOrThrow(principal, 'EXPORT_DOWNLOAD', {
        providerId: job.provider_id,
        branchId: job.branch_id,
      });
    } else {
      authorizeOrThrow(principal, 'EXPORT_DOWNLOAD');
    }
    if (job.requested_by !== principal.userId && !principal.platformRoles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Export download is restricted to its authorized requester.',
      });
    }

    const csv = [
      'export_ref,report_kind,cutoff_at,sample_metric',
      [
        sanitizeCsvTextCell(job.export_ref),
        sanitizeCsvTextCell(job.report_kind),
        sanitizeCsvTextCell(job.cutoff_at),
        formatCsvNumericCell(0),
      ].join(','),
    ].join('\n');

    return {
      exportRef: job.export_ref,
      contentType: 'text/csv; charset=utf-8',
      csv,
    };
  }
}
