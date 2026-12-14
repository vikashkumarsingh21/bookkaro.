import type { CategoryBookingRequest, LaunchCategory } from './index.js';

export interface PublishedOffer {
  id: string;
  category: LaunchCategory;
  label: string;
  amount_minor: string;
  policy_version_id: string;
  rate_id: string | null;
  form_version: number;
  terms: { cancellationSummary?: string; noShowSummary?: string; arrivalSummary?: string };
  details: {
    dateOverrides?: Record<string, number>;
    minNights?: number;
    maxNights?: number;
    checkIn?: string;
    checkOut?: string;
    maxAdults?: number;
    maxChildren?: number;
    tax?: string;
    start?: string;
    end?: string;
    duration?: number;
    turnover?: number;
    minParty?: number;
    maxParty?: number;
    minSpend?: string;
    before?: number;
    after?: number;
    priceKind?: string;
  };
}

function validDate(value: string) {
  const ms = Date.parse(value + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(ms) ||
    new Date(ms).toISOString().slice(0, 10) !== value
  )
    throw Error('Choose a valid date.');
  return ms;
}

export function reviewedAmount(offer: PublishedOffer, sel: CategoryBookingRequest): number {
  if (offer.category !== sel.category) throw Error('Choose an offering in this category.');
  const details = offer.details;
  let total = BigInt(offer.amount_minor);
  if (sel.category === 'HOTEL_STAY') {
    const start = validDate(sel.checkInDate);
    const nights = (validDate(sel.checkOutDate) - start) / 86400000;
    if (nights < (details.minNights ?? 1) || nights > (details.maxNights ?? 30))
      throw Error('These dates are outside the permitted length of stay.');
    if (
      !Number.isSafeInteger(sel.roomCount) ||
      sel.roomCount < 1 ||
      !Number.isSafeInteger(sel.adults) ||
      sel.adults < 1 ||
      sel.adults > (details.maxAdults ?? 0) * sel.roomCount ||
      !Number.isSafeInteger(sel.children) ||
      sel.children < 0 ||
      sel.children > (details.maxChildren ?? 0) * sel.roomCount
    )
      throw Error('Check the room count and guest limits.');
    total = 0n;
    for (let i = 0; i < nights; i++) {
      const date = new Date(start + 86400000 * i).toISOString().slice(0, 10);
      total += BigInt(details.dateOverrides?.[date] ?? offer.amount_minor) * BigInt(sel.roomCount);
    }
  } else if (sel.category === 'RESTAURANT_TABLE') {
    validDate(sel.reservationDate);
    if (
      !Number.isInteger(sel.partySize) ||
      sel.partySize < (details.minParty ?? 1) ||
      sel.partySize > (details.maxParty ?? 0)
    )
      throw Error('Check the session party size.');
  } else {
    validDate(sel.appointmentDate);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sel.appointmentTime))
      throw Error('Choose a valid local time.');
  }
  if (total < 0n || total > BigInt(Number.MAX_SAFE_INTEGER))
    throw Error('Amount outside supported range.');
  return Number(total);
}
