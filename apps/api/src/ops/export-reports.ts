import { BadRequestException } from '@nestjs/common';
import {
  sanitizeCsvTextCell,
  type CreateExportJobDto,
  type ExportReportKind,
  type PermissionAction,
} from '@bookkaro/contracts';
import type { PoolClient } from 'pg';

interface Report {
  action: PermissionAction;
  provider: string;
  branch?: string;
  category?: string;
  table: string;
  date: string;
  dimensions: string[];
  measures: Record<string, string>;
}

const reports: Record<ExportReportKind, Report> = {
  BOOKING_OPERATIONS: {
    action: 'BOOKING_READ',
    table: 'bookings',
    date: 'created_at',
    provider: 'provider_id',
    branch: 'branch_id',
    category: 'category_code',
    dimensions: ['category_code', 'state'],
    measures: { bookings: 'count(*)' },
  },
  FINANCE_SUMMARY: {
    action: 'FINANCE_REPORT_READ',
    table: 'provider_invoices',
    date: 'created_at',
    provider: 'provider_id',
    dimensions: ['kind', 'status', 'currency'],
    measures: {
      invoices: 'count(*)',
      subtotal_minor: 'sum(subtotal_minor)',
      tax_minor: 'sum(tax_minor)',
      total_minor: 'sum(total_minor)',
    },
  },
  CRM_LEADS: {
    action: 'CRM_LEAD_READ',
    table: 'crm_leads',
    date: 'created_at',
    provider: 'converted_provider_id',
    category: 'category_code',
    dimensions: ['category_code', 'stage'],
    measures: { leads: 'count(*)' },
  },
  AUDIT_LOG: {
    action: 'AUDIT_READ',
    table: 'audit_events',
    date: 'occurred_at',
    provider: 'provider_id',
    dimensions: ['actor_role', 'action'],
    measures: { events: 'count(*)' },
  },
};

export function reportDefinition(kind: ExportReportKind) {
  if (!Object.hasOwn(reports, kind)) throw new BadRequestException('Choose a supported report.');
  return reports[kind];
}
function instant(value: unknown) {
  if (value === undefined) return null;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    throw new BadRequestException('Report timestamps require an ISO instant with a timezone.');
  return new Date(value).toISOString();
}

export async function createReportCsv(
  client: PoolClient,
  dto: CreateExportJobDto,
  ref: string,
  cutoff: Date,
) {
  const report = reportDefinition(dto.reportKind);
  for (const id of [dto.providerId, dto.branchId]) {
    if (
      id !== undefined &&
      (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    )
      throw new BadRequestException('Invalid provider or branch identifier.');
  }
  const filters = dto.filters ?? {};
  if (
    typeof filters !== 'object' ||
    Array.isArray(filters) ||
    Object.keys(filters).some((key) => !['fromUtc', 'toUtc', 'categoryCode'].includes(key))
  )
    throw new BadRequestException('Unsupported report filters.');
  const from = instant(filters.fromUtc);
  const to = instant(filters.toUtc);
  const category = filters.categoryCode;
  if (from && to && from >= to) throw new BadRequestException('Report end must follow its start.');
  if (
    category !== undefined &&
    (!report.category ||
      typeof category !== 'string' ||
      !['HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT'].includes(category))
  )
    throw new BadRequestException('Unsupported category for this report.');
  if (dto.branchId && (!dto.providerId || !report.branch))
    throw new BadRequestException('This branch filter requires a provider and a booking report.');
  if (
    dto.branchId &&
    !(
      await client.query('SELECT 1 FROM bookkaro.branches WHERE id=$1 AND provider_id=$2', [
        dto.branchId,
        dto.providerId,
      ])
    ).rowCount
  )
    throw new BadRequestException('The selected branch does not belong to the provider.');

  const params: unknown[] = [dto.providerId ?? null, from, to, cutoff];
  const where = [
    `($1::uuid IS NULL OR ${report.provider} = $1)`,
    `($2::timestamptz IS NULL OR ${report.date} >= $2)`,
    `($3::timestamptz IS NULL OR ${report.date} < $3)`,
    `${report.date} <= $4`,
  ];
  if (dto.branchId) where.push(`${report.branch} = $${params.push(dto.branchId)}::uuid`);
  if (category) where.push(`${report.category} = $${params.push(category)}`);
  const groups = report.dimensions.join(', ');
  const sums = Object.entries(report.measures).map(([name, sql]) => `${sql}::text AS ${name}`);
  const { rows } = await client.query<Record<string, string>>(
    `SELECT ${groups}, ${sums.join(', ')} FROM bookkaro.${report.table} WHERE ${where.join(' AND ')} GROUP BY ${groups} ORDER BY ${groups}`,
    params,
  );
  const metadata = [
    ref,
    dto.reportKind,
    cutoff.toISOString(),
    'Asia/Kolkata',
    dto.providerId,
    dto.branchId,
    from,
    to,
    category as string | undefined,
  ];
  const fixed = metadata.map((value) => sanitizeCsvTextCell(value)).join(',');
  const measures = Object.keys(report.measures);
  const header = [
    'export_ref',
    'report_kind',
    'generated_at_utc',
    'timezone',
    'provider_id',
    'branch_id',
    'from_utc_inclusive',
    'to_utc_exclusive',
    'category_filter',
    ...report.dimensions,
    ...measures,
  ].join(',');
  // Empty cohorts retain their filters and timestamp, with no dimension or measure values.
  const records = rows.map((row) =>
    [
      fixed,
      ...report.dimensions.map((key) => sanitizeCsvTextCell(row[key])),
      ...measures.map((key) => BigInt(row[key]!).toString()),
    ].join(','),
  );
  if (!records.length)
    records.push([fixed, ...report.dimensions.map(() => ''), ...measures.map(() => '')].join(','));
  return [header, ...records].join('\r\n');
}
