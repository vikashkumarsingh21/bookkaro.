import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  computeHotelPricingPreview,
  enumerateStayDates,
  evaluatePublicationReadiness,
  parseRupeesToPaise,
  validateHotelRatePlanInput,
  validateHotelRoomTypeInput,
  validateRadiusKm,
  validateRestaurantSessionInput,
  validateRestaurantTableInput,
  validateSalonServiceInput,
} from '../apps/api/dist/catalogue/catalogue-validators.js';

// 1. Verify Milestone 3 migrations (0008-0011) contain required tables, FKs, and immutability
const m3Files = [
  'database/migrations/0008_catalogue_shared_and_policies.sql',
  'database/migrations/0009_hotel_catalogue_and_inventory.sql',
  'database/migrations/0010_restaurant_and_salon_catalogue.sql',
  'database/migrations/0011_milestone3_rls_and_projections.sql',
];
const m3Sql = m3Files.map((f) => readFileSync(resolve(process.cwd(), f), 'utf8')).join('\n');

assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.services/);
assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.capacity_units/);
assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.hotel_room_types/);
assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.hotel_rate_plan_versions/);
assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.hotel_nightly_inventory/);
assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.restaurant_tables/);
assert.match(m3Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.restaurant_session_rules/);
assert.match(m3Sql, /prevent_published_rate_mutation/);
assert.match(m3Sql, /allocated_units <= total_units/);

// 2. P3-04: Exact decimal rupee -> paise conversion & local calendar stay dates
assert.equal(parseRupeesToPaise('1500'), 150000);
assert.equal(parseRupeesToPaise('2499.50'), 249950);
assert.throws(() => parseRupeesToPaise('-100'));
assert.throws(() => parseRupeesToPaise('12.345'));

assert.deepEqual(enumerateStayDates('2026-12-18', '2026-12-20'), ['2026-12-18', '2026-12-19']);
assert.throws(() => enumerateStayDates('2026-12-20', '2026-12-18'));

assert.throws(() =>
  validateHotelRoomTypeInput({
    name: 'Queen',
    bedConfig: '1 Queen',
    maxAdults: 0,
    policyVersionId: 'pol-1',
  }),
);
assert.throws(() =>
  validateHotelRatePlanInput({
    nightlyRateMinor: 240000,
    taxDisclosureJson: { taxLabel: '', rateDisclosure: '' },
    checkInTime: '13:00',
    checkOutTime: '11:00',
  }),
);

// 3. P3-04 & P3-13: Read-only hotel pricing preview (complete vs incomplete)
const incompletePreview = computeHotelPricingPreview({
  roomTypeId: 'rt-1',
  checkInDate: '2026-12-18',
  checkOutDate: '2026-12-20',
  roomCount: 1,
  ratePlan: null,
  policyVersionId: null,
});
assert.equal(incompletePreview.status, 'INCOMPLETE_CONFIGURATION');
assert.ok((incompletePreview.missingItems?.length ?? 0) >= 2);

const completePreview = computeHotelPricingPreview({
  roomTypeId: 'rt-1',
  checkInDate: '2026-12-18',
  checkOutDate: '2026-12-20',
  roomCount: 2,
  ratePlan: {
    id: 'rp-1',
    nightlyRateMinor: 240000,
    dateOverrides: { '2026-12-19': 280000 },
    taxDisclosure: '12% GST extra',
    status: 'PUBLISHED',
  },
  policyVersionId: 'pol-1',
});
assert.equal(completePreview.status, 'COMPLETE');
assert.equal(completePreview.nights, 2);
// (240000 * 2) + (280000 * 2) = 1040000
assert.equal(completePreview.totalMinor, 1040000);

// 4. P3-06: Restaurant validation (capacity, duration, turnover, party bounds, cross-midnight)
assert.throws(() =>
  validateRestaurantTableInput({ tableCode: 'T1', label: 'Table 1', seatingCapacity: 0 }),
);
assert.throws(() =>
  validateRestaurantSessionInput({
    label: 'Dinner',
    windowStart: '19:00',
    windowEnd: '21:00',
    durationMinutes: 0,
    turnoverMinutes: 15,
    minPartySize: 2,
    maxPartySize: 6,
    eligibleTableIds: ['tbl-1'],
    policyVersionId: 'pol-1',
  }),
);
assert.throws(() =>
  validateRestaurantSessionInput({
    label: 'Dinner',
    windowStart: '19:00',
    windowEnd: '21:00',
    durationMinutes: 90,
    turnoverMinutes: 15,
    minPartySize: 6,
    maxPartySize: 2,
    eligibleTableIds: ['tbl-1'],
    policyVersionId: 'pol-1',
  }),
);
// Cross-midnight window is allowed when crossesMidnight: true
validateRestaurantSessionInput({
  label: 'Late Dinner',
  windowStart: '22:00',
  windowEnd: '01:00',
  crossesMidnight: true,
  durationMinutes: 90,
  turnoverMinutes: 15,
  minPartySize: 1,
  maxPartySize: 6,
  eligibleTableIds: ['tbl-1'],
  policyVersionId: 'pol-1',
});

// 5. P3-07: Salon validation (duration > 0, nonnegative buffers)
assert.throws(() =>
  validateSalonServiceInput({
    name: 'Haircut',
    durationMinutes: 0,
    priceMinor: 65000,
    priceKind: 'FIXED',
    policyVersionId: 'pol-1',
  }),
);
assert.throws(() =>
  validateSalonServiceInput({
    name: 'Haircut',
    durationMinutes: 45,
    bufferAfterMinutes: -5,
    priceMinor: 65000,
    priceKind: 'FIXED',
    policyVersionId: 'pol-1',
  }),
);

// 6. P3-09: Publication readiness gates
const blockedReadiness = evaluatePublicationReadiness({
  providerId: 'prov-1',
  providerStatus: 'DRAFT',
  checks: {
    supportedLaunchCategory: true,
    approvedVerification: false,
    validBranchAddressAndCoords: true,
    publicIdentityAndContact: true,
    configuredCategoryOffering: true,
    categoryInventoryConfigured: true,
    customerPolicyConfigured: true,
    commercialSetupComplete: false,
    notSuspended: true,
  },
});
assert.equal(blockedReadiness.catalogueEligible, false);
assert.equal(blockedReadiness.bookingEngineOperational, false);
assert.equal(blockedReadiness.blockingItems.length, 2);

// 7. P3-11: Radius validation (default 5 km, custom 1..100 km)
assert.equal(validateRadiusKm(undefined), 5);
assert.equal(validateRadiusKm(25), 25);
assert.throws(() => validateRadiusKm(0));
assert.throws(() => validateRadiusKm(101));

console.log('BOOKKARO Milestone 3 catalogue, readiness, and discovery tests passed.');
