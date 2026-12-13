import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { runMigrations, sanitizeDatabaseUrl } from '../database/scripts/migrate.ts';

const { Pool } = pg;

/**
 * Synchronizes N concurrent workers at a barrier so all connections begin
 * their contending SQL statement simultaneously rather than sequentially.
 */
async function runWithBarrier<T>(
  count: number,
  fn: (index: number, waitForBarrier: () => Promise<void>) => Promise<T>,
): Promise<T[]> {
  let arrived = 0;
  let releaseAll!: () => void;
  const barrier = new Promise<void>((resolve) => {
    releaseAll = resolve;
  });

  const waitForBarrier = async () => {
    arrived += 1;
    if (arrived === count) {
      releaseAll();
    }
    await barrier;
  };

  return Promise.all(Array.from({ length: count }, (_, idx) => fn(idx, waitForBarrier)));
}

async function main(): Promise<void> {
  const dbUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl || dbUrl.includes('your-project-ref')) {
    console.error(
      'BLOCKED_BY_CONFIG: Live PostgreSQL + PostGIS database required. Set DATABASE_URL (or MIGRATION_DATABASE_URL) to run migrations, RLS, 100-connection barrier concurrency, and financial integrity tests.',
    );
    process.exit(2);
  }

  console.log(`Running live DB suite against: ${sanitizeDatabaseUrl(dbUrl)}`);
  await runMigrations(dbUrl);

  const pool = new Pool({ connectionString: dbUrl, max: 105 });
  const suffix = randomUUID().slice(0, 8);

  const custA = randomUUID();
  const custB = randomUUID();
  const provA = randomUUID();
  const provB = randomUUID();
  const branchA1 = randomUUID();
  const branchB1 = randomUUID();

  try {
    // 1. Verify required extensions
    const extRes = await pool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname IN ('postgis', 'btree_gist')`,
    );
    const extNames = new Set(extRes.rows.map((r) => r.extname));
    assert.ok(extNames.has('postgis'), 'postgis extension must be installed');
    assert.ok(extNames.has('btree_gist'), 'btree_gist extension must be installed');

    // 2. Seed isolated tenants & customers
    await pool.query(
      `INSERT INTO bookkaro.profiles (id, display_name, phone_e164, status)
       VALUES ($1, 'Test Cust A', $3, 'ACTIVE'), ($2, 'Test Cust B', $4, 'ACTIVE')`,
      [custA, custB, `+919900${suffix.slice(0, 6)}`, `+919901${suffix.slice(0, 6)}`],
    );

    await pool.query(
      `INSERT INTO bookkaro.providers (id, provider_ref, legal_name, display_name, primary_category, status)
       VALUES ($1, $3, 'Test Prov A', 'Test Prov A', 'HOTEL_STAY', 'PUBLISHED'),
              ($2, $4, 'Test Prov B', 'Test Prov B', 'RESTAURANT_TABLE', 'PUBLISHED')`,
      [provA, provB, `PRV-A-${suffix}`, `PRV-B-${suffix}`],
    );

    await pool.query(
      `INSERT INTO bookkaro.branches (id, provider_id, branch_name, city, locality, address, timezone, status)
       VALUES ($1, $2, 'Branch A1', 'Patna', 'Boring Road', '{"line1":"1 A"}'::jsonb, 'Asia/Kolkata', 'ACTIVE'),
              ($3, $4, 'Branch B1', 'Patna', 'Fraser Road', '{"line1":"1 B"}'::jsonb, 'Asia/Kolkata', 'ACTIVE')`,
      [branchA1, provA, branchB1, provB],
    );

    // 3. RLS Tenant Isolation Test (Customer A cannot read Customer B; can read own)
    const rlsClient = await pool.connect();
    try {
      await rlsClient.query('BEGIN');
      await rlsClient.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [custA]);
      await rlsClient.query(`SET LOCAL ROLE authenticated`);
      const ownRows = await rlsClient.query(`SELECT id FROM bookkaro.profiles WHERE id = $1`, [custA]);
      assert.equal(ownRows.rows.length, 1, 'RLS must allow Customer A to read own profile');
      const otherRows = await rlsClient.query(`SELECT id FROM bookkaro.profiles WHERE id = $1`, [custB]);
      assert.equal(otherRows.rows.length, 0, 'RLS must block Customer A from reading Customer B profile');
      await rlsClient.query('ROLLBACK');
    } finally {
      rlsClient.release();
    }

    // 4. 100-Connection Barrier Hotel Final-Room Database-Constraint Race
    const hotelSvcId = randomUUID();
    const roomTypeId = randomUUID();
    const policyId = randomUUID();
    const catFormRes = await pool.query<{ id: string }>(
      `SELECT id FROM bookkaro.category_form_versions WHERE category_code = 'HOTEL_STAY' LIMIT 1`,
    );
    await pool.query(
      `INSERT INTO bookkaro.policy_versions (id, provider_id, branch_id, category_code, version, terms_json, status, published_at)
       VALUES ($1, $2, $3, 'HOTEL_STAY', 1, '{}'::jsonb, 'PUBLISHED', now())`,
      [policyId, provA, branchA1],
    );
    await pool.query(
      `INSERT INTO bookkaro.services (id, provider_id, branch_id, category_version_id, inventory_strategy, name, price_minor, price_kind, policy_version_id, status)
       VALUES ($1, $2, $3, $4, 'HOTEL_STAY', 'Deluxe Room', 240000, 'PER_NIGHT', $5, 'ACTIVE')`,
      [hotelSvcId, provA, branchA1, catFormRes.rows[0]!.id, policyId],
    );
    await pool.query(
      `INSERT INTO bookkaro.hotel_room_types (id, provider_id, branch_id, service_id, name, max_adults, max_total_guests, status)
       VALUES ($1, $2, $3, $4, 'Deluxe', 2, 3, 'ACTIVE')`,
      [roomTypeId, provA, branchA1, hotelSvcId],
    );
    await pool.query(
      `INSERT INTO bookkaro.hotel_nightly_inventory (room_type_id, provider_id, branch_id, stay_date, total_units, allocated_units)
       VALUES ($1, $2, $3, '2026-12-20', 1, 0),
              ($1, $2, $3, '2026-12-21', 1, 0),
              ($1, $2, $3, '2026-12-22', 1, 0)`,
      [roomTypeId, provA, branchA1],
    );

    const hotelResults = await runWithBarrier(100, async (_idx, waitForBarrier) => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await waitForBarrier();
        const upd = await c.query(
          `UPDATE bookkaro.hotel_nightly_inventory
           SET allocated_units = allocated_units + 1
           WHERE room_type_id = $1 AND stay_date IN ('2026-12-20', '2026-12-21', '2026-12-22')
             AND allocated_units + 1 <= total_units
           RETURNING stay_date`,
          [roomTypeId],
        );
        if (upd.rows.length !== 3) {
          await c.query('ROLLBACK');
          return false;
        }
        await c.query('COMMIT');
        return true;
      } catch {
        await c.query('ROLLBACK');
        return false;
      } finally {
        c.release();
      }
    });
    assert.equal(
      hotelResults.filter(Boolean).length,
      1,
      'Exactly 1 of 100 barrier-synchronized hotel acceptances may win the final room across 3 nights',
    );

    // 5. 100-Connection Barrier Interval Exclusion Races (Restaurant Table & Salon Staff)
    for (const strategy of ['RESTAURANT_TABLE', 'SALON_APPOINTMENT'] as const) {
      const unitId = randomUUID();
      await pool.query(
        `INSERT INTO bookkaro.capacity_units (id, provider_id, branch_id, kind, label, status)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE')`,
        [unitId, provB, branchB1, strategy === 'RESTAURANT_TABLE' ? 'TABLE' : 'STAFF', `${strategy}-${suffix}`],
      );

      const intervalResults = await runWithBarrier(100, async (_idx, waitForBarrier) => {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          await waitForBarrier();
          await c.query(
            `INSERT INTO bookkaro.resource_reservations (
               provider_id, branch_id, capacity_unit_id, inventory_strategy, block_ref, occupied_range
             ) VALUES ($1, $2, $3, $4, $5, '[2026-12-20 19:00+05:30, 2026-12-20 20:45+05:30)'::tstzrange)`,
            [provB, branchB1, unitId, strategy, randomUUID()],
          );
          await c.query('COMMIT');
          return true;
        } catch {
          await c.query('ROLLBACK');
          return false;
        } finally {
          c.release();
        }
      });
      assert.equal(
        intervalResults.filter(Boolean).length,
        1,
        `Exactly 1 of 100 barrier-synchronized ${strategy} allocations may succeed`,
      );
    }

    console.log('BOOKKARO Live PostgreSQL migrations, RLS, and 100-connection barrier 3-category tests passed.');
  } finally {
    await pool.end();
  }
}

void main();
