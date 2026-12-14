import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  reviewedAmount,
  type CategoryBookingRequest,
  type CreateBookingCommandDto,
  type PublishedOffer,
} from '@bookkaro/contracts';
import type { PoolClient } from 'pg';

export async function quoteSelection(
  client: PoolClient,
  providerId: string,
  branchId: string,
  sel: CategoryBookingRequest,
  timezone: string,
) {
  const offerId =
    sel.category === 'HOTEL_STAY'
      ? sel.roomTypeId
      : sel.category === 'RESTAURANT_TABLE'
        ? sel.sessionId
        : sel.serviceId;
  const result = await client.query<PublishedOffer>(
    'SELECT * FROM bookkaro.booking_offers WHERE provider_id=$1 AND branch_id=$2 AND id=$3 AND category=$4',
    [providerId, branchId, offerId, sel.category],
  );
  const offer = result.rows[0];
  if (!offer) throw new ConflictException('The selected offering is no longer available.');
  let totalMinor: number;
  try {
    totalMinor = reviewedAmount(offer, sel);
  } catch (e) {
    throw new BadRequestException(e instanceof Error ? e.message : 'Invalid selection.');
  }
  const d = offer.details;
  let startLocal: string;
  let endLocal: string | null = null;
  if (sel.category === 'HOTEL_STAY') {
    startLocal = sel.checkInDate + ' ' + d.checkIn;
    endLocal = sel.checkOutDate + ' ' + d.checkOut;
  } else if (sel.category === 'RESTAURANT_TABLE') {
    startLocal = sel.reservationDate + ' ' + d.start;
  } else {
    startLocal = sel.appointmentDate + ' ' + sel.appointmentTime;
  }
  const times = await client.query<{ start: Date; end: Date | null }>(
    'SELECT $1::timestamp AT TIME ZONE $3 AS start, $2::timestamp AT TIME ZONE $3 AS end',
    [startLocal, endLocal, timezone],
  );
  const { start: startsAt, end } = times.rows[0]!;
  const endsAt = end ?? new Date(startsAt.getTime() + (d.duration ?? 0) * 60000);
  return {
    offer,
    totalMinor,
    startsAt,
    endsAt,
    bufferBefore: d.before ?? 0,
    bufferAfter: d.turnover ?? d.after ?? 0,
  };
}

export async function resolveBookingReview(
  client: PoolClient,
  dto: CreateBookingCommandDto,
  timezone: string,
) {
  const quote = await quoteSelection(client, dto.providerId, dto.branchId, dto.selection, timezone);
  const { offer, totalMinor } = quote;
  const versions = dto.reviewedVersions;
  if (
    !offer ||
    offer.policy_version_id !== dto.acknowledgedPolicyVersionId ||
    offer.policy_version_id !== versions.policyVersionId ||
    offer.form_version !== versions.categoryFormVersion ||
    (offer.rate_id && offer.rate_id !== versions.ratePlanVersionId)
  ) {
    throw new ConflictException({
      code: 'REVIEW_STALE',
      message: 'Offering or terms changed. Refresh and review again.',
    });
  }
  if (versions.expectedTotalMinor !== totalMinor)
    throw new ConflictException({
      code: 'REVIEW_STALE',
      message: 'Price changed. Refresh and review again.',
    });
  return quote;
}
