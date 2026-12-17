import assert from 'node:assert/strict';
import { ConflictException, GoneException } from '@nestjs/common';
import type { AuthenticatedPrincipal, CreateBookingCommandDto } from '@bookkaro/contracts';
import { AuditService } from '../apps/api/dist/audit/audit.service.js';
import { BookingEngineService } from '../apps/api/dist/booking/booking-engine.service.js';
import { evaluateCompletionBillingEligibility } from '../apps/api/dist/commercial/money-engine.js';
import type { DatabaseService } from '../apps/api/dist/db/database.service.js';
import { PortalOnboardingController } from '../apps/api/dist/routes/portal-onboarding.controller.js';

// (a) Subscription provider gets 0% commission on COMPLETED bookings
const subResult = evaluateCompletionBillingEligibility({
  bookingId: '11111111-1111-4111-8111-111111111111',
  providerId: '22222222-2222-4222-8222-222222222222',
  categoryCode: 'HOTEL_STAY',
  bookingState: 'COMPLETED',
  completionVersion: 1,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: '33333333-3333-4333-8333-333333333333',
    planVersionId: '44444444-4444-4444-8444-444444444444',
    mode: 'SUBSCRIPTION',
    rateFraction: null,
  },
  billComponents: { stayChargeMinor: 250000 },
});
assert.equal(subResult.classification, 'INELIGIBLE_SUBSCRIPTION');

// (b) Commission provider gets exact 10% (Hotels), 5% (Restaurants), 10% (Salons) only on COMPLETED
const hotelComm = evaluateCompletionBillingEligibility({
  bookingId: '11111111-1111-4111-8111-111111111112',
  providerId: '22222222-2222-4222-8222-222222222222',
  categoryCode: 'HOTEL_STAY',
  bookingState: 'COMPLETED',
  completionVersion: 1,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: '33333333-3333-4333-8333-333333333333',
    planVersionId: '44444444-4444-4444-8444-444444444444',
    mode: 'COMMISSION',
    rateFraction: '0.1',
    roundingMode: 'HALF_UP',
  },
  billComponents: { stayChargeMinor: 250000 },
});
assert.equal(hotelComm.classification, 'ACCRUED');
assert.equal(hotelComm.commissionMinor, 25000);

const restaurantComm = evaluateCompletionBillingEligibility({
  bookingId: '11111111-1111-4111-8111-111111111113',
  providerId: '22222222-2222-4222-8222-222222222222',
  categoryCode: 'RESTAURANT_TABLE',
  bookingState: 'COMPLETED',
  completionVersion: 1,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: '33333333-3333-4333-8333-333333333333',
    planVersionId: '44444444-4444-4444-8444-444444444444',
    mode: 'COMMISSION',
    rateFraction: '0.05',
    roundingMode: 'HALF_UP',
  },
  billComponents: { reservationChargeMinor: 20000 },
});
assert.equal(restaurantComm.classification, 'ACCRUED');
assert.equal(restaurantComm.commissionMinor, 1000);

const salonComm = evaluateCompletionBillingEligibility({
  bookingId: '11111111-1111-4111-8111-111111111114',
  providerId: '22222222-2222-4222-8222-222222222222',
  categoryCode: 'SALON_APPOINTMENT',
  bookingState: 'COMPLETED',
  completionVersion: 1,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: '33333333-3333-4333-8333-333333333333',
    planVersionId: '44444444-4444-4444-8444-444444444444',
    mode: 'COMMISSION',
    rateFraction: '0.1',
    roundingMode: 'HALF_UP',
  },
  billComponents: { serviceChargeMinor: 150000 },
});
assert.equal(salonComm.classification, 'ACCRUED');
assert.equal(salonComm.commissionMinor, 15000);

for (const nonCompletedState of ['CANCELLED', 'DECLINED', 'EXPIRED', 'NO_SHOW']) {
  const res = evaluateCompletionBillingEligibility({
    bookingId: '11111111-1111-4111-8111-111111111115',
    providerId: '22222222-2222-4222-8222-222222222222',
    categoryCode: 'SALON_APPOINTMENT',
    bookingState: nonCompletedState,
    completionVersion: null,
    finalBillVersion: null,
    expectedFinalBillVersion: null,
    fulfilmentEvidenceVerified: false,
    agreementSnapshot: {
      agreementId: '33333333-3333-4333-8333-333333333333',
      planVersionId: '44444444-4444-4444-8444-444444444444',
      mode: 'COMMISSION',
      rateFraction: '0.1',
    },
    billComponents: { serviceChargeMinor: 150000 },
  });
  assert.equal(res.classification, 'INELIGIBLE_STATE');
}

// (c) PAUSED_OVERDUE blocks new bookings (409 PROVIDER_BILLING_PAUSED)
const mockPausedDb = {
  withTransaction: async <T>(fn: (client: unknown) => Promise<T>): Promise<T> => {
    const client = {
      query: async (sql: string) => {
        if (sql.includes('FROM bookkaro.idempotency_records')) {
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO bookkaro.idempotency_records')) {
          return { rows: [] };
        }
        if (sql.includes('FROM bookkaro.providers p')) {
          return {
            rows: [
              {
                provider_id: '22222222-2222-4222-8222-222222222222',
                primary_category: 'SALON_SPA',
                provider_status: 'PUBLISHED',
                branch_status: 'ACTIVE',
                timezone: 'Asia/Kolkata',
                response_policy: null,
              },
            ],
          };
        }
        if (sql.includes('FROM bookkaro.provider_agreements a')) {
          return {
            rows: [
              {
                id: '33333333-3333-4333-8333-333333333333',
                plan_version_id: '44444444-4444-4444-8444-444444444444',
                mode: 'SUBSCRIPTION',
                billing_status: 'PAUSED_OVERDUE',
                rate_fraction: null,
                subscription_minor: '49900',
                rules_snapshot: {},
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
    return fn(client);
  },
} as unknown as DatabaseService;

const bookingEngine = new BookingEngineService(mockPausedDb, new AuditService(mockPausedDb));
const customerPrincipal: AuthenticatedPrincipal = {
  userId: '55555555-5555-4555-8555-555555555555',
  email: 'customer@bookkaro.in',
  phone: '+919876543210',
  phoneVerified: true,
  accountStatus: 'ACTIVE',
  aal: 'aal1',
  platformRoles: [],
  providerMemberships: [],
};
const bookingDto: CreateBookingCommandDto = {
  providerId: '22222222-2222-4222-8222-222222222222',
  branchId: '66666666-6666-4666-8666-666666666666',
  selection: {
    category: 'SALON_SPA',
    serviceId: '77777777-7777-4777-8777-777777777777',
    date: '2026-12-20',
    startTime: '11:00',
  },
  reviewedVersions: { policyVersion: 1 },
} as unknown as CreateBookingCommandDto;

await assert.rejects(
  () => bookingEngine.createBookingRequest(customerPrincipal, 'idem-paused-0001', bookingDto),
  (err: unknown) => {
    assert.ok(err instanceof ConflictException);
    const resp = err.getResponse() as { code?: string };
    assert.equal(resp.code, 'PROVIDER_BILLING_PAUSED');
    return true;
  },
);

// (d) Expired (>72h) and reused activation tokens fail
const expiredTokenDb = {
  query: async () => ({
    rows: [
      {
        business_name: 'Patna Heritage Inn',
        email: 'owner@patnaheritage.in',
        expires_at: new Date(Date.now() - 1000),
        consumed_at: null,
        expired: true,
        model_type: 'SUBSCRIPTION',
        subscription_tier: 'BASIC_499',
        monthly_fee_minor: '49900',
        commission_rate_bps: null,
        onboarding_fee_minor: '0',
        grace_period_days: 7,
      },
    ],
  }),
  withTransaction: async <T>(fn: (client: unknown) => Promise<T>): Promise<T> =>
    fn({
      query: async () => ({
        rows: [
          {
            id: '88888888-8888-4888-8888-888888888888',
            application_id: '99999999-9999-4999-8999-999999999999',
            provider_id: '22222222-2222-4222-8222-222222222222',
            email: 'owner@patnaheritage.in',
            consumed_at: new Date().toISOString(),
            expired: false,
            owner_name: 'Owner',
            phone: '+919876543210',
          },
        ],
      }),
    }),
} as unknown as DatabaseService;

const portalController = new PortalOnboardingController(
  expiredTokenDb,
  new AuditService(expiredTokenDb),
);

await assert.rejects(
  () => portalController.validateActivationToken('expired-token-123'),
  (err: unknown) => err instanceof GoneException,
);

await assert.rejects(
  () =>
    portalController.activateProviderAccount({
      token: 'reused-token-123',
      password: 'StrongPassword#2026',
    }),
  (err: unknown) => err instanceof GoneException,
);

console.log('BOOKKARO Step 2 dual commercial models, pause, and activation token tests passed.');
