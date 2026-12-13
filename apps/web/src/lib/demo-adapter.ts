import {
  calculateHotelNights,
  type CategoryBookingRequest,
  type DemoBusiness,
  type DemoRequestReceipt,
  type LaunchCategory,
} from '@bookkaro/contracts';
import { DEMO_BUSINESSES } from '../data/demo-businesses';
import { loadWebPublicConfig } from './env';

export interface SearchFilterCriteria {
  category: LaunchCategory;
  destination: string;
  query?: string;
}

export type DemoSubmissionResult =
  | { ok: true; receipt: DemoRequestReceipt }
  | {
      ok: false;
      code:
        | 'DEMO_DISABLED'
        | 'INVALID_INPUT'
        | 'UNAVAILABLE_SELECTION'
        | 'PRICE_CHANGED'
        | 'SUBMISSION_FAILED';
      message: string;
      fieldErrors?: Record<string, string>;
      updatedEstimateMinor?: number;
    };

export function listDemoBusinesses(criteria: SearchFilterCriteria): DemoBusiness[] {
  const config = loadWebPublicConfig();
  if (!config.enableDemoFixtures) {
    return [];
  }

  const dest = criteria.destination.trim().toLowerCase();
  const query = (criteria.query ?? '').trim().toLowerCase();

  return DEMO_BUSINESSES.filter((biz) => {
    if (biz.category !== criteria.category) return false;

    if (dest) {
      const loc = `${biz.city} ${biz.locality}`.toLowerCase();
      const matchesDirect = loc.includes(dest);
      const matchesPatna = dest.includes('patna') && biz.city.toLowerCase().includes('patna');
      if (!matchesDirect && !matchesPatna) return false;
    }

    if (query) {
      const text = `${biz.name} ${biz.locality} ${biz.shortDescription} ${biz.facilities.join(' ')}`.toLowerCase();
      if (!text.includes(query)) return false;
    }

    return true;
  });
}

export function getDemoBusinessBySlug(slug: string): DemoBusiness | null {
  const config = loadWebPublicConfig();
  if (!config.enableDemoFixtures) {
    return null;
  }
  return DEMO_BUSINESSES.find((biz) => biz.slug === slug) ?? null;
}

export function submitDemoBookingRequest(
  request: CategoryBookingRequest,
  options?: {
    simulatePriceChanged?: boolean;
    simulateSubmissionFailure?: boolean;
  },
): DemoSubmissionResult {
  const config = loadWebPublicConfig();
  if (!config.enableDemoFixtures) {
    return {
      ok: false,
      code: 'DEMO_DISABLED',
      message: 'Demonstration booking adapter is disabled in this environment.',
    };
  }

  const business = getDemoBusinessBySlug(request.businessSlug);
  if (!business || business.category !== request.category) {
    return {
      ok: false,
      code: 'UNAVAILABLE_SELECTION',
      message: 'Selected business or category is not available in the demo catalogue.',
    };
  }

  if (options?.simulateSubmissionFailure) {
    return {
      ok: false,
      code: 'SUBMISSION_FAILED',
      message:
        'Simulated network/server failure: your request was not submitted. Your inputs are preserved so you can retry safely.',
    };
  }

  if (request.category === 'HOTEL_STAY' && business.category === 'HOTEL_STAY') {
    const nights = calculateHotelNights(request.checkInDate, request.checkOutDate);
    const fieldErrors: Record<string, string> = {};
    if (nights <= 0) {
      fieldErrors.checkOutDate = 'Check-out date must be after check-in date.';
    }
    if (request.roomCount < 1) {
      fieldErrors.roomCount = 'Select at least 1 room.';
    }
    if (request.adults < 1) {
      fieldErrors.adults = 'At least 1 adult is required.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Please fix the highlighted stay details.',
        fieldErrors,
      };
    }

    const room = business.roomTypes.find((r) => r.id === request.roomTypeId);
    if (!room || !room.availableForDemo) {
      return {
        ok: false,
        code: 'UNAVAILABLE_SELECTION',
        message: `Selected room "${room?.name ?? request.roomTypeId}" is unavailable in this demo. Please choose another room type.`,
      };
    }

    const totalMinor = room.nightlyRate.amountMinor * nights * request.roomCount;
    if (options?.simulatePriceChanged) {
      return {
        ok: false,
        code: 'PRICE_CHANGED',
        message:
          'Demo price-change check: the room rate updated since you opened the form. Review the refreshed estimate and resubmit.',
        updatedEstimateMinor: totalMinor + 20000 * nights * request.roomCount,
      };
    }

    return {
      ok: true,
      receipt: {
        demoReference: `BK-DEMO-H-${String(Date.now()).slice(-4)}`,
        isDemo: true,
        status: 'REQUESTED',
        statusLabel: 'Requested — awaiting provider confirmation',
        category: 'HOTEL_STAY',
        businessName: business.name,
        branchName: business.branchName,
        summaryLines: [
          `Dates: ${request.checkInDate} to ${request.checkOutDate} (${nights} ${nights === 1 ? 'night' : 'nights'})`,
          `Room: ${room.name} × ${request.roomCount}`,
          `Guests: ${request.adults} adults, ${request.children} children`,
        ],
        estimatedTotal: { currency: 'INR', amountMinor: totalMinor },
        priceBasisNote: `${business.taxDisclosure} Direct payment at property.`,
        paymentMode: 'PAY_AT_PROVIDER',
        submittedAtIso: new Date().toISOString(),
        notice:
          'Demonstration receipt only. No real room inventory was reserved and no booking was sent to a live hotel.',
      },
    };
  }

  if (request.category === 'RESTAURANT_TABLE' && business.category === 'RESTAURANT_TABLE') {
    const fieldErrors: Record<string, string> = {};
    if (!request.reservationDate) {
      fieldErrors.reservationDate = 'Choose a reservation date.';
    }
    if (request.partySize < 1 || request.partySize > 20) {
      fieldErrors.partySize = 'Party size must be between 1 and 20 guests.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Please fix the highlighted table reservation details.',
        fieldErrors,
      };
    }

    const session = business.sessions.find((s) => s.id === request.sessionId);
    if (!session || !session.availableForDemo) {
      return {
        ok: false,
        code: 'UNAVAILABLE_SELECTION',
        message: `Selected session "${session?.label ?? request.sessionId}" is unavailable in this demo. Please choose another session.`,
      };
    }

    if (options?.simulatePriceChanged) {
      return {
        ok: false,
        code: 'PRICE_CHANGED',
        message:
          'Demo price-change check: the session cover charge updated. Review the refreshed terms and resubmit.',
        updatedEstimateMinor: session.reservationCharge.amountMinor + 10000,
      };
    }

    return {
      ok: true,
      receipt: {
        demoReference: `BK-DEMO-R-${String(Date.now()).slice(-4)}`,
        isDemo: true,
        status: 'REQUESTED',
        statusLabel: 'Requested — awaiting provider confirmation',
        category: 'RESTAURANT_TABLE',
        businessName: business.name,
        branchName: business.branchName,
        summaryLines: [
          `Date & session: ${request.reservationDate} · ${session.label} (${session.timeWindow})`,
          `Party size: ${request.partySize} ${request.partySize === 1 ? 'guest' : 'guests'}`,
          `Seating preference (request only): ${request.seatingPreference}`,
        ],
        estimatedTotal: session.reservationCharge,
        priceBasisNote: `${session.minSpendNote} Meal costs are separate and paid at the venue.`,
        paymentMode: 'PAY_AT_PROVIDER',
        submittedAtIso: new Date().toISOString(),
        notice:
          'Demonstration receipt only. No real table was reserved and no food order was created.',
      },
    };
  }

  if (request.category === 'SALON_APPOINTMENT' && business.category === 'SALON_APPOINTMENT') {
    const fieldErrors: Record<string, string> = {};
    if (!request.appointmentDate) {
      fieldErrors.appointmentDate = 'Choose an appointment date.';
    }
    if (!request.appointmentTime) {
      fieldErrors.appointmentTime = 'Choose a preferred time.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Please fix the highlighted appointment details.',
        fieldErrors,
      };
    }

    const service = business.services.find((s) => s.id === request.serviceId);
    if (!service || !service.availableForDemo) {
      return {
        ok: false,
        code: 'UNAVAILABLE_SELECTION',
        message: `Selected service "${service?.name ?? request.serviceId}" is unavailable in this demo. Please choose another service.`,
      };
    }

    if (options?.simulatePriceChanged) {
      return {
        ok: false,
        code: 'PRICE_CHANGED',
        message:
          'Demo price-change check: the service price updated. Review the refreshed estimate and resubmit.',
        updatedEstimateMinor: service.price.amountMinor + 5000,
      };
    }

    return {
      ok: true,
      receipt: {
        demoReference: `BK-DEMO-S-${String(Date.now()).slice(-4)}`,
        isDemo: true,
        status: 'REQUESTED',
        statusLabel: 'Requested — awaiting provider confirmation',
        category: 'SALON_APPOINTMENT',
        businessName: business.name,
        branchName: business.branchName,
        summaryLines: [
          `Service: ${service.name} (${service.durationMinutes} min)`,
          `Preferred time: ${request.appointmentDate} at ${request.appointmentTime} IST`,
          `Staff preference (not yet allocated): ${request.staffPreference}`,
        ],
        estimatedTotal: service.price,
        priceBasisNote: `${service.priceKind === 'FIXED' ? 'Fixed service estimate' : 'Starting price'}. Paid directly at the salon.`,
        paymentMode: 'PAY_AT_PROVIDER',
        submittedAtIso: new Date().toISOString(),
        notice:
          'Demonstration receipt only. Staff allocation is only secured after real provider confirmation in Milestone 4.',
      },
    };
  }

  return {
    ok: false,
    code: 'INVALID_INPUT',
    message: 'Unsupported booking category.',
  };
}
