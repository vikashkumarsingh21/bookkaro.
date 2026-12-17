'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import { BookingPhoneVerification } from './BookingPhoneVerification';
import {
  formatInrFromPaise,
  reviewedAmount,
  type BookingSummaryDto,
  type CategoryBookingRequest,
  type PublishedOffer,
} from '@bookkaro/contracts';
import { createSupabaseBrowserClient } from '../lib/supabase/client';
import { callDomainApi } from '../lib/api-client';

export function LiveBookingForm({
  providerId,
  branchId,
  offers,
  destination,
  initial,
}: {
  providerId: string;
  branchId: string;
  offers: PublishedOffer[];
  destination: string;
  initial: {
    date: string;
    checkIn: string;
    checkOut: string;
    partySize: string;
    time: string;
    offer: string;
    rooms: string;
    children: string;
  };
}) {
  const [offerId, setOfferId] = useState(
    offers.find((o) => o.id === initial.offer)?.id ?? offers[0]!.id,
  );
  const [date, setDate] = useState(initial.date || initial.checkIn);
  const [end, setEnd] = useState(initial.checkOut);
  const [time, setTime] = useState(initial.time);
  const [rooms, setRooms] = useState(Number(initial.rooms) || 1);
  const [people, setPeople] = useState(Number(initial.partySize) || 1);
  const [children, setChildren] = useState(Number(initial.children) || 0);
  const [seatingPreference, setSeatingPreference] = useState('ANY');
  const [staffPreference, setStaffPreference] = useState('ANY');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [verifyPhone, setVerifyPhone] = useState(false);
  const [login, setLogin] = useState('');
  const [receipt, setReceipt] = useState<BookingSummaryDto | null>(null);
  const retry = useRef({ body: '', key: '' });
  const offer = offers.find((o) => o.id === offerId)!;
  const base = { businessSlug: branchId, destination };
  const selection: CategoryBookingRequest =
    offer.category === 'HOTEL_STAY'
      ? {
          ...base,
          category: offer.category,
          roomTypeId: offerId,
          checkInDate: date,
          checkOutDate: end,
          roomCount: rooms,
          adults: people,
          children,
        }
      : offer.category === 'RESTAURANT_TABLE'
        ? {
            ...base,
            category: offer.category,
            sessionId: offerId,
            reservationDate: date,
            partySize: people,
            seatingPreference,
          }
        : {
            ...base,
            category: offer.category,
            serviceId: offerId,
            appointmentDate: date,
            appointmentTime: time,
            staffPreference,
          };
  let amount: number | null = null;
  let validation = '';
  try {
    amount = reviewedAmount(offer, selection);
  } catch (e) {
    validation = e instanceof Error ? e.message : 'Check the selection.';
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || amount === null || !ack) return;
    setBusy(true);
    setMessage('');
    try {
      const auth = await createSupabaseBrowserClient()?.auth.getSession();
      const token = auth?.data.session?.access_token;
      if (!token) {
        const params = new URLSearchParams({
          offer: offerId,
          date,
          checkOut: end,
          time,
          rooms: String(rooms),
          partySize: String(people),
          children: String(children),
        });
        setLogin('/login?next=' + encodeURIComponent(location.pathname + '?' + params));
        return;
      }
      const body = {
        providerId,
        branchId,
        selection,
        reviewedVersions: {
          policyVersionId: offer.policy_version_id,
          categoryFormVersion: offer.form_version,
          ratePlanVersionId: offer.rate_id ?? undefined,
          expectedTotalMinor: amount,
        },
        acknowledgedPolicyVersionId: offer.policy_version_id,
      };
      const serialized = JSON.stringify(body);
      if (retry.current.body !== serialized)
        retry.current = { body: serialized, key: crypto.randomUUID() };
      const res = await callDomainApi<BookingSummaryDto>('/bookings', {
        method: 'POST',
        body,
        accessToken: token,
        idempotencyKey: retry.current.key,
      });
      if (res.ok) setReceipt(res.data);
      else if (res.error.code === 'PHONE_VERIFICATION_REQUIRED') setVerifyPhone(true);
      else setMessage(res.error.message || 'Request failed. Please retry.');
    } catch {
      setMessage('Could not submit. Retry with the same selection.');
    } finally {
      setBusy(false);
    }
  }
  if (receipt)
    return (
      <article role="status">
        <h2>Requested</h2>
        <p>Reference {receipt.bookingRef}. Your request is awaiting provider confirmation.</p>
        <Link href="/bookings">View my bookings</Link>
      </article>
    );
  const d = offer.details;
  return (
    <>
      <form
        onSubmit={submit}
        onChange={() => {
          setAck(false);
          setLogin('');
          setMessage('');
        }}
        className="bk-live-form"
      >
        <label>
          Offering
          <select value={offerId} onChange={(e) => setOfferId(e.target.value)}>
            {offers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {offer.category === 'HOTEL_STAY' ? 'Check in' : 'Date'}
          <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {offer.category === 'HOTEL_STAY' && (
          <>
            <label>
              Check out
              <input required type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
            <label>
              Rooms
              <input
                type="number"
                min="1"
                required
                value={rooms}
                onChange={(e) => setRooms(e.target.valueAsNumber || 0)}
              />
            </label>
          </>
        )}
        {offer.category !== 'SALON_APPOINTMENT' && (
          <label>
            {offer.category === 'HOTEL_STAY' ? 'Adults' : 'Guests'}
            <input
              type="number"
              min="1"
              required
              value={people}
              onChange={(e) => setPeople(e.target.valueAsNumber || 0)}
            />
          </label>
        )}
        {offer.category === 'HOTEL_STAY' && (
          <label>
            Children
            <input
              type="number"
              min="0"
              required
              value={children}
              onChange={(e) => setChildren(e.target.valueAsNumber || 0)}
            />
          </label>
        )}
        {offer.category === 'RESTAURANT_TABLE' && (
          <label>
            Seating preference (not guaranteed)
            <select
              value={seatingPreference}
              onChange={(e) => setSeatingPreference(e.target.value)}
            >
              <option value="ANY">Any available table</option>
              <option value="INDOOR">Indoor dining</option>
              <option value="OUTDOOR">Outdoor / patio</option>
              <option value="QUIET">Quiet corner</option>
            </select>
          </label>
        )}
        {offer.category === 'SALON_APPOINTMENT' && (
          <>
            <label>
              Appointment time
              <input required type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label>
              Staff preference
              <select
                value={staffPreference}
                onChange={(e) => setStaffPreference(e.target.value)}
              >
                <option value="ANY">Any eligible staff member</option>
                <option value="SENIOR">Senior specialist (if available)</option>
                <option value="FEMALE">Female specialist</option>
                <option value="MALE">Male specialist</option>
              </select>
            </label>
          </>
        )}
        {d.duration && (
          <p>
            {d.start && 'Session starts at ' + d.start + '. '}
            {d.duration} minutes
          </p>
        )}
        {d.checkIn && (
          <p>
            Arrival {d.checkIn} · Departure {d.checkOut}
          </p>
        )}
        <p>
          {amount === null
            ? validation
            : (d.priceKind === 'STARTING_FROM' ? 'Starting from ' : 'Estimate ') +
              formatInrFromPaise(amount) +
              ' · Pay at provider'}
        </p>
        {d.tax && <p>{d.tax}</p>}
        {d.minSpend && <p>Minimum spend at venue {formatInrFromPaise(Number(d.minSpend))}</p>}
        <p>
          {offer.terms.cancellationSummary} {offer.terms.noShowSummary} {offer.terms.arrivalSummary}
        </p>
        <label>
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => {
              e.stopPropagation();
              setAck(e.target.checked);
            }}
            required
          />{' '}
          I have reviewed the price and booking terms.
        </label>
        <button
          className="bk-btn bk-btn--primary"
          disabled={busy || !ack || amount === null || verifyPhone}
        >
          {busy ? 'Submitting…' : 'Request booking'}
        </button>
        {login && <Link href={login}>Sign in with Google or email to submit</Link>}
        {message && <p role="alert">{message}</p>}
      </form>
      {verifyPhone && (
        <BookingPhoneVerification
          onVerified={() => {
            setVerifyPhone(false);
            setMessage('Mobile number verified. Submit your booking request.');
          }}
        />
      )}
    </>
  );
}
