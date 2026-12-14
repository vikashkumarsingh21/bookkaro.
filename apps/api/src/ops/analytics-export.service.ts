import { randomBytes } from 'node:crypto';
import { ForbiddenException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type ExportReportKind,
  type AuthenticatedPrincipal,
  type CreateExportJobDto,
} from '@bookkaro/contracts';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { createReportCsv, reportDefinition } from './export-reports.js';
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
      converted_sessions: string;
    }>(
      `WITH telemetry AS (
        SELECT count(*) AS sessions, count(submitted_booking_id) AS converted
        FROM bookkaro.search_session_telemetry
        WHERE NOT is_synthetic AND ($3::text IS NULL OR category_code=$3)
      ) SELECT
         COUNT(DISTINCT b.id) AS total_requests,
         COUNT(DISTINCT b.id) FILTER (
           WHERE EXISTS (
             SELECT 1 FROM bookkaro.booking_events be
             WHERE be.booking_id = b.id AND be.event_type = 'ACCEPTED'
           )
         ) AS accepted_ever,
         COUNT(DISTINCT b.id) FILTER (WHERE b.state = 'COMPLETED') AS completed_count,
         COUNT(DISTINCT b.id) FILTER (WHERE b.state = 'CANCELLED') AS cancelled_count,
         COUNT(DISTINCT b.id) FILTER (WHERE b.state = 'NO_SHOW') AS no_show_count,
         (SELECT sessions FROM telemetry) AS telemetry_sessions,
         (SELECT converted FROM telemetry) AS converted_sessions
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
      filters.providerId || filters.branchId || telemetrySessions === 0
        ? {
            status: 'UNAVAILABLE',
            value: null,
            reason: 'No comparable search session cohort is available for this scope.',
          }
        : {
            status: 'AVAILABLE',
            value: Number(
              ((Number(row?.converted_sessions ?? 0) / telemetrySessions) * 100).toFixed(2),
            ),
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

  private authorizeReport(
    principal: AuthenticatedPrincipal,
    action: 'EXPORT_CREATE' | 'EXPORT_DOWNLOAD',
    dto: CreateExportJobDto,
  ) {
    const report = reportDefinition(dto.reportKind);
    const scope = { providerId: dto.providerId, branchId: dto.branchId ?? null };
    const role = authorizeOrThrow(principal, action, scope);
    if (role === 'PROVIDER_OWNER' || role === 'BRANCH_MANAGER') {
      if (dto.reportKind !== 'BOOKING_OPERATIONS' && dto.reportKind !== 'FINANCE_SUMMARY')
        throw new ForbiddenException('This report requires operations access.');
      authorizeOrThrow(principal, report.action, scope);
    } else {
      authorizeOrThrow(
        principal,
        dto.reportKind === 'BOOKING_OPERATIONS' ? 'ANALYTICS_READ' : report.action,
      );
    }
  }

  async createExportJob(principal: AuthenticatedPrincipal, dto: CreateExportJobDto) {
    this.authorizeReport(principal, 'EXPORT_CREATE', dto);
    const ref = `EXP-${randomBytes(12).toString('hex').toUpperCase()}`;
    return this.db.withTransaction(async (client) => {
      await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const cutoff = (await client.query<{ time: Date }>('SELECT now() AS time')).rows[0]!.time;
      const csv = await createReportCsv(client, dto, ref, cutoff);
      const job = (
        await client.query<{ id: string; cutoff_at: Date }>(
          `INSERT INTO bookkaro.export_jobs (export_ref,requested_by,provider_id,branch_id,report_kind,filters_json,cutoff_at,status,expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,now(),'READY',now()+interval '1 hour')
         RETURNING id,export_ref,report_kind,cutoff_at,status,expires_at`,
          [
            ref,
            principal.userId,
            dto.providerId ?? null,
            dto.branchId ?? null,
            dto.reportKind,
            dto.filters ?? {},
          ],
        )
      ).rows[0]!;
      await client.query('INSERT INTO bookkaro.export_snapshots(job_id,csv) VALUES ($1,$2)', [
        job.id,
        csv,
      ]);
      return job;
    });
  }

  async downloadExport(principal: AuthenticatedPrincipal, exportId: string) {
    const job = (
      await this.db.query<{
        id: string;
        export_ref: string;
        requested_by: string;
        provider_id: string | null;
        branch_id: string | null;
        report_kind: ExportReportKind;
      }>(
        'SELECT id, export_ref, requested_by, provider_id, branch_id, report_kind FROM bookkaro.export_jobs WHERE id=$1',
        [exportId],
      )
    ).rows[0];
    if (!job) throw new NotFoundException('Export job not found.');
    this.authorizeReport(principal, 'EXPORT_DOWNLOAD', {
      reportKind: job.report_kind,
      providerId: job.provider_id ?? undefined,
      branchId: job.branch_id ?? undefined,
    });
    if (job.requested_by !== principal.userId && !principal.platformRoles.includes('SUPER_ADMIN'))
      throw new ForbiddenException('Export is restricted to its authorized requester.');
    const result = await this.db.query<{ csv: string }>(
      `SELECT s.csv FROM bookkaro.export_snapshots s JOIN bookkaro.export_jobs j ON j.id=s.job_id
      WHERE j.id=$1 AND j.status='READY' AND j.expires_at > now()`,
      [job.id],
    );
    if (!result.rows[0])
      throw new GoneException('This report has expired. Generate a fresh export.');
    return {
      exportRef: job.export_ref,
      contentType: 'text/csv; charset=utf-8',
      csv: result.rows[0].csv,
    };
  }
}
