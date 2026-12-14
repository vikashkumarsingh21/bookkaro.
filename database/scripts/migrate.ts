import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const { Pool } = pg;

export function sanitizeDatabaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  return `${parsed.protocol}//${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
}

export async function runMigrations(databaseUrl: string): Promise<{
  applied: string[];
  skipped: string[];
}> {
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const migrationsDir = path.join(process.cwd(), 'database/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('bookkaro.schema_migrations'))");
    await client.query(`CREATE SCHEMA IF NOT EXISTS bookkaro;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS bookkaro.schema_migrations (
        filename text PRIMARY KEY,
        checksum_sha256 text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const existingRes = await client.query<{ filename: string; checksum_sha256: string }>(
      `SELECT filename, checksum_sha256 FROM bookkaro.schema_migrations`,
    );
    const existingMap = new Map(existingRes.rows.map((r) => [r.filename, r.checksum_sha256]));

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const canonical = sql.replace(/\r\n/g, '\n');
      const checksum = createHash('sha256').update(canonical).digest('hex');

      const prevChecksum = existingMap.get(file);
      if (prevChecksum) {
        // Legacy Windows checkouts may have recorded CRLF bytes for the very same SQL.
        const legacyWindows = createHash('sha256')
          .update(canonical.replace(/\n/g, '\r\n'))
          .digest('hex');
        const rawChecksum = createHash('sha256').update(sql).digest('hex');
        if (
          prevChecksum !== checksum &&
          prevChecksum !== legacyWindows &&
          prevChecksum !== rawChecksum
        ) {
          throw new Error(
            `Checksum mismatch for already-applied migration ${file}. Never edit applied migrations without a repair strategy.`,
          );
        }
        skipped.push(file);
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO bookkaro.schema_migrations (filename, checksum_sha256) VALUES ($1, $2)`,
          [file, checksum],
        );
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    client.release(true);
    await pool.end();
  }

  return { applied, skipped };
}

async function main(): Promise<void> {
  const dbUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl || dbUrl.includes('your-project-ref')) {
    console.error(
      'BLOCKED_BY_CONFIG: Set MIGRATION_DATABASE_URL or DATABASE_URL (direct session-mode PostgreSQL + PostGIS) before running db:migrate.',
    );
    process.exit(2);
  }

  console.log(`Target database (sanitized): ${sanitizeDatabaseUrl(dbUrl)}`);
  const result = await runMigrations(dbUrl);
  console.log(
    JSON.stringify({
      status: 'OK',
      appliedCount: result.applied.length,
      skippedCount: result.skipped.length,
      applied: result.applied,
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
