import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AuthenticatedPrincipal } from '../packages/contracts/dist/index.js';
import { evaluateAuthorization } from '../apps/api/dist/auth/permissions.js';
import {
  computeHotelNetDeltaPlan,
  validateCompletionEligibility,
  validateFulfilmentEventOrder,
  validateNoShowEligibility,
} from '../apps/api/dist/booking/lifecycle-validators.js';

// 1. Verify Milestone 5 SQL migrations (0015-0017)
const m5Files = [
  'database/migrations/0015_amendments_and_reschedule.sql',
  'database/migrations/0016_fulfilment_completion_and_noshow.sql',
  'database/migrations/0017_support_tickets_and_rls.sql',
];
const m5Sql = m5Files.map((f) => readFileSync(resolve(process.cwd(), f), 'utf8')).join('\n');

assert.match(m5Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.booking_amendments/);
assert.match(m5Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.booking_fulfilment_events/);
assert.match(m5Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.booking_final_bills/);
assert.match(m5Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.support_tickets/);
assert.match(m5Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.support_ticket_events/);
assert.match(m5Sql, /PROVIDER_REPORTED_NOT_GATEWAY_VERIFIED/);

// 2. Hotel net-delta replacement with own-overlap credit
const deltas = computeHotelNetDeltaPlan([
  // Night 1: already allocated 2/2 (this booking holds 1). Moving out of Night 1 -> delta -1
  {
    roomTypeId: 'rt-1',
    stayDate: '2026-12-18',
    totalUnits: 2,
    currentTotalAllocated: 2,
    thisBookingCurrentUnits: 1,
    replacementUnits: 0,
  },
  // Night 2: already allocated 2/2 (this booking holds 1). Staying on Night 2 -> delta 0 (no spare room needed!)
  {
    roomTypeId: 'rt-1',
    stayDate: '2026-12-19',
    totalUnits: 2,
    currentTotalAllocated: 2,
    thisBookingCurrentUnits: 1,
    replacementUnits: 1,
  },
  // Night 3: 1/2 allocated (this booking holds 0). Adding Night 3 -> delta +1
  {
    roomTypeId: 'rt-1',
    stayDate: '2026-12-20',
    totalUnits: 2,
    currentTotalAllocated: 1,
    thisBookingCurrentUnits: 0,
    replacementUnits: 1,
  },
]);
assert.deepEqual(
  deltas.map((d) => ({ date: d.stayDate, delta: d.delta, next: d.nextAllocated })),
  [
    { date: '2026-12-18', delta: -1, next: 1 },
    { date: '2026-12-19', delta: 0, next: 2 },
    { date: '2026-12-20', delta: 1, next: 2 },
  ],
);

// Reject if replacement night has zero remaining capacity
assert.throws(() =>
  computeHotelNetDeltaPlan([
    {
      roomTypeId: 'rt-1',
      stayDate: '2026-12-21',
      totalUnits: 2,
      currentTotalAllocated: 2,
      thisBookingCurrentUnits: 0,
      replacementUnits: 1,
    },
  ]),
);

// 3. Fulfilment event ordering & future-time rejection
const nowMs = Date.UTC(2026, 11, 18, 12, 0, 0);
assert.throws(() =>
  validateFulfilmentEventOrder({
    category: 'HOTEL_STAY',
    existingKinds: [],
    nextKind: 'HOTEL_CHECKOUT',
    eventTimeMs: nowMs - 1000,
    dbNowMs: nowMs,
  }),
);
assert.throws(() =>
  validateFulfilmentEventOrder({
    category: 'RESTAURANT_TABLE',
    existingKinds: [],
    nextKind: 'RESTAURANT_ATTENDANCE',
    eventTimeMs: nowMs + 60_000,
    dbNowMs: nowMs,
  }),
);
validateFulfilmentEventOrder({
  category: 'HOTEL_STAY',
  existingKinds: ['HOTEL_ARRIVAL'],
  nextKind: 'HOTEL_CHECKOUT',
  eventTimeMs: nowMs - 1000,
  dbNowMs: nowMs,
});

// 4. Completion gates & final-bill approval distinction
assert.equal(
  validateCompletionEligibility({
    category: 'HOTEL_STAY',
    fulfilmentKinds: ['HOTEL_ARRIVAL'],
    scheduledServiceEndMs: nowMs - 1000,
    dbNowMs: nowMs,
    hasExceptionTicket: false,
    originalEstimateMinor: 240000,
    finalAmountMinor: 240000,
    customerBillApproved: false,
    customerAcknowledged: true,
  }).ok,
  false,
);

const billCheck = validateCompletionEligibility({
  category: 'SALON_APPOINTMENT',
  fulfilmentKinds: ['SALON_COMPLETION_EVIDENCE'],
  scheduledServiceEndMs: nowMs - 1000,
  dbNowMs: nowMs,
  hasExceptionTicket: false,
  originalEstimateMinor: 65000,
  finalAmountMinor: 85000,
  customerBillApproved: false,
  customerAcknowledged: true,
});
assert.equal(billCheck.ok, false);
if (!billCheck.ok) {
  assert.equal(billCheck.code, 'FINAL_BILL_APPROVAL_REQUIRED');
}

// 5. Category-specific no-show eligibility
assert.equal(
  validateNoShowEligibility({
    category: 'RESTAURANT_TABLE',
    fulfilmentKinds: ['RESTAURANT_ATTENDANCE'],
    startsAtMs: nowMs - 30 * 60_000,
    dbNowMs: nowMs,
    configuredGraceMinutes: 15,
  }).ok,
  false,
);
assert.equal(
  validateNoShowEligibility({
    category: 'HOTEL_STAY',
    fulfilmentKinds: [],
    startsAtMs: nowMs - 20 * 60_000,
    dbNowMs: nowMs,
    configuredGraceMinutes: 120,
  }).ok,
  false,
);
assert.equal(
  validateNoShowEligibility({
    category: 'HOTEL_STAY',
    fulfilmentKinds: [],
    startsAtMs: nowMs - 120 * 60_000,
    dbNowMs: nowMs,
    configuredGraceMinutes: 120,
  }).ok,
  true,
);

// 6. Support ticket review requires MFA aal2
const supportNoMfa: AuthenticatedPrincipal = {
  userId: 'sup-1',
  phoneE164: null,
  email: 'support@bookkaro.local',
  phoneVerified: false,
  aal: 'aal1',
  tokenIssuedAtSec: 1000,
  accountStatus: 'ACTIVE',
  platformRoles: ['SUPPORT_AGENT'],
  memberships: [],
};
assert.equal(evaluateAuthorization(supportNoMfa, 'TICKET_REVIEW').allowed, false);
assert.equal(evaluateAuthorization({ ...supportNoMfa, aal: 'aal2' }, 'TICKET_REVIEW').allowed, true);

console.log('BOOKKARO Milestone 5 lifecycle, amendment, completion, no-show, and ticket tests passed.');
