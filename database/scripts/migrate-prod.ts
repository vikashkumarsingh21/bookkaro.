import pg from 'pg';
import { runMigrations, sanitizeDatabaseUrl } from './migrate.ts';

const { Pool } = pg;

const REQUIRED_EXTENSIONS = ['postgis', 'btree_gist'];
const REQUIRED_TABLES = [
  'providers',
  'branches',
  'bookings',
  'resource_reservations',
  'booking_events',
  'outbox_events',
  'audit_events',
  'provider_applications',
  'provider_activation_tokens',
  'portal_credentials',
  'provider_agreements',
  'provider_invoices',
  'financial_line_entries',
];

async function verifySchemaIntegrity(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const extRes = await pool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname = ANY($1::text[])`,
      [REQUIRED_EXTENSIONS],
    );
    const installedExts = new Set(extRes.rows.map((r) => r.extname));
    for (const ext of REQUIRED_EXTENSIONS) {
      if (!installedExts.has(ext)) {
        throw new Error(`Missing required PostgreSQL extension: ${ext}`);
      }
    }

    const tblRes = await pool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'bookkaro' AND table_name = ANY($1::text[])`,
      [REQUIRED_TABLES],
    );
    const existingTables = new Set(tblRes.rows.map((r) => r.table_name));
    for (const tbl of REQUIRED_TABLES) {
      if (!existingTables.has(tbl)) {
        throw new Error(`Missing required table: bookkaro.${tbl}`);
      }
    }
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const dbUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl || dbUrl.includes('your-project-ref') || dbUrl.includes('postgres:postgres@localhost')) {
    console.error(
      'BLOCKED_BY_CONFIG: Set MIGRATION_DATABASE_URL or production DATABASE_URL before running db:migrate:prod.',
    );
    process.exit(2);
  }

  const result = await runMigrations(dbUrl);
  await verifySchemaIntegrity(dbUrl);
  console.log(
    JSON.stringify({
      database: sanitizeDatabaseUrl(dbUrl),
      appliedCount: result.applied.length,
      skippedCount: result.skipped.length,
      applied: result.applied,
      schemaIntegrity: 'ok',
    }),
  );
}

main().catch((err) => {
  console.error('db:migrate:prod failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
