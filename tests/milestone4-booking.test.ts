import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AuthenticatedPrincipal } from '../packages/contracts/dist/index.js';
import { evaluateAuthorization } from '../apps/api/dist/auth/permissions.js';
import { calculateStaffedResponseDeadline } from '../apps/api/dist/booking/deadline.js';
import { hashCanonicalPayload } from '../apps/api/dist/booking/idempotency.js';
import { computeBackoffSeconds } from '../apps/worker/dist/outbox-processor.js';

// 1. Verify Milestone 4 SQL migrations & database invariants
const m4Files = [
  'database/migrations/0012_booking_core_and_snapshots.sql',
  'database/migrations/0013_booking_allocations_and_blocks.sql',
  'database/migrations/0014_milestone4_rls.sql',
];
const m4Sql = m4Files.map((f) => readFileSync(resolve(process.cwd(), f), 'utf8')).join('\n');

assert.match(m4Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.bookings/);
assert.match(m4Sql, /prevent_booking_event_mutation/);
assert.match(m4Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.outbox_events/);
assert.match(m4Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.outbox_consumer_dedup/);
assert.match(m4Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.hotel_nightly_allocations/);
assert.match(m4Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.resource_reservations/);
assert.match(
  m4Sql,
  /EXCLUDE USING gist \(capacity_unit_id WITH =, occupied_range WITH &&\) WHERE \(released_at IS NULL\)/,
);
assert.match(m4Sql, /chk_rr_nonempty_half_open/);
assert.match(m4Sql, /uq_rr_active_booking/);

// 2. Staffed response-window calculation (Asia/Kolkata, skips closed intervals & holidays)
const salonPolicy = {
  timeZone: 'Asia/Kolkata',
  staffedResponseMinutes: 30,
  cutoffMinutesBeforeStart: 15,
  weeklyResponseWindows: {
    0: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    1: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    2: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    3: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    4: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    5: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
    6: [{ startMinute: 9 * 60, endMinute: 21 * 60 }],
  },
  closedDates: new Set(['2026-12-19']),
};

// Case A: Within open window (10:00 IST -> 10:30 IST)
const reqA = new Date('2026-12-18T10:00:00+05:30');
const apptA = new Date('2026-12-18T12:00:00+05:30');
const dlA = calculateStaffedResponseDeadline(reqA, apptA, salonPolicy);
assert.equal(dlA.toISOString(), new Date('2026-12-18T10:30:00+05:30').toISOString());

// Case B: Near closing (20:45 IST) with 2026-12-19 closed -> skips overnight & holiday -> 2026-12-20 09:15 IST
const reqB = new Date('2026-12-18T20:45:00+05:30');
const apptB = new Date('2026-12-20T11:00:00+05:30');
const dlB = calculateStaffedResponseDeadline(reqB, apptB, salonPolicy);
assert.equal(dlB.toISOString(), new Date('2026-12-20T09:15:00+05:30').toISOString());

// Case C: Rejects when deadline exceeds appointmentStart - cutoffMinutesBeforeStart
assert.throws(() =>
  calculateStaffedResponseDeadline(
    new Date('2026-12-18T10:00:00+05:30'),
    new Date('2026-12-18T10:40:00+05:30'),
    salonPolicy,
  ),
);

// 3. Canonical idempotency payload hashing
const hash1 = hashCanonicalPayload({ expectedVersion: 1, reason: 'ok', nested: { b: 2, a: 1 } });
const hash2 = hashCanonicalPayload({ nested: { a: 1, b: 2 }, reason: 'ok', expectedVersion: 1 });
const hash3 = hashCanonicalPayload({ expectedVersion: 2, reason: 'ok', nested: { a: 1, b: 2 } });
assert.equal(hash1, hash2);
assert.notEqual(hash1, hash3);

// 4. Outbox bounded exponential backoff
assert.equal(computeBackoffSeconds(1), 10);
assert.equal(computeBackoffSeconds(2), 20);
assert.equal(computeBackoffSeconds(10), 300);

// 5. RBAC: SERVICE_STAFF cannot accept/decline or manage manual blocks; BRANCH_MANAGER scoped
const staff: AuthenticatedPrincipal = {
  userId: 'staff-1',
  phoneE164: '+919800000010',
  email: null,
  phoneVerified: true,
  aal: 'aal1',
  tokenIssuedAtSec: 1000,
  accountStatus: 'ACTIVE',
  platformRoles: [],
  memberships: [
    { id: 'm1', providerId: 'p1', branchId: 'b1', role: 'SERVICE_STAFF', status: 'ACTIVE' },
  ],
};
assert.equal(
  evaluateAuthorization(staff, 'BOOKING_DECIDE', { providerId: 'p1', branchId: 'b1' }).allowed,
  false,
);
assert.equal(
  evaluateAuthorization(staff, 'MANUAL_BLOCK_MANAGE', { providerId: 'p1', branchId: 'b1' }).allowed,
  false,
);

const mgr: AuthenticatedPrincipal = {
  ...staff,
  userId: 'mgr-1',
  memberships: [
    { id: 'm2', providerId: 'p1', branchId: 'b1', role: 'BRANCH_MANAGER', status: 'ACTIVE' },
  ],
};
assert.equal(
  evaluateAuthorization(mgr, 'BOOKING_DECIDE', { providerId: 'p1', branchId: 'b1' }).allowed,
  true,
);
assert.equal(
  evaluateAuthorization(mgr, 'BOOKING_DECIDE', { providerId: 'p1', branchId: 'b2' }).allowed,
  false,
);

console.log('BOOKKARO Milestone 4 booking, deadline, idempotency, outbox, and RBAC tests passed.');
