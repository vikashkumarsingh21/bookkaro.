'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type {
  CategoryBookingRequest,
  DemoBusiness,
  DemoRequestReceipt,
} from '@bookkaro/contracts';
import { calculateHotelNights, formatInrFromPaise } from '@bookkaro/contracts';
import {
  Button,
  CounterControl,
  ErrorState,
  InputField,
  PriceSummary,
  SelectField,
  StatusBadge,
} from '@bookkaro/ui';
import { submitDemoBookingRequest } from '../lib/demo-adapter';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export interface RequestReviewClientProps {
  business: DemoBusiness;
}

export function RequestReviewClient({ business }: RequestReviewClientProps) {
  const searchParams = useSearchParams();
  const selectedCity = searchParams.get('city') ?? business.city;

  // Hotel state
  const [checkInDate, setCheckInDate] = useState(searchParams.get('checkIn') ?? '2026-12-18');
  const [checkOutDate, setCheckOutDate] = useState(searchParams.get('checkOut') ?? '2026-12-20');
  const [roomTypeId, setRoomTypeId] = useState(
    business.category === 'HOTEL_STAY' ? (business.roomTypes[0]?.id ?? '') : '',
  );
  const [roomCount, setRoomCount] = useState(Number(searchParams.get('rooms') ?? '1') || 1);
  const [adults, setAdults] = useState(Number(searchParams.get('adults') ?? '2') || 2);
  const [children, setChildren] = useState(Number(searchParams.get('children') ?? '0') || 0);

  // Restaurant state
  const [reservationDate, setReservationDate] = useState(
    searchParams.get('date') ?? '2026-12-18',
  );
  const [sessionId, setSessionId] = useState(
    business.category === 'RESTAURANT_TABLE' ? (business.sessions[0]?.id ?? '') : '',
  );
  const [partySize, setPartySize] = useState(Number(searchParams.get('partySize') ?? '2') || 2);
  const [seatingPreference, setSeatingPreference] = useState('No preference');

  // Salon state
  const [serviceId, setServiceId] = useState(
    business.category === 'SALON_APPOINTMENT' ? (business.services[0]?.id ?? '') : '',
  );
  const [appointmentDate, setAppointmentDate] = useState(
    searchParams.get('date') ?? '2026-12-18',
  );
  const [appointmentTime, setAppointmentTime] = useState(searchParams.get('time') ?? '11:00');
  const [staffPreference, setStaffPreference] = useState(
    business.category === 'SALON_APPOINTMENT'
      ? (business.services[0]?.eligibleStaff[0] ?? 'Any available stylist')
      : '',
  );

  // Edge state simulation toggles (explicit QA/demo controls)
  const [simulatePriceChanged, setSimulatePriceChanged] = useState(false);
  const [simulateSubmissionFailure, setSimulateSubmissionFailure] = useState(false);

  // Submission state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [priceChangeNotice, setPriceChangeNotice] = useState<{
    message: string;
    updatedMinor: number;
  } | null>(null);
  const [receipt, setReceipt] = useState<DemoRequestReceipt | null>(null);

  function buildPayload(): CategoryBookingRequest {
    if (business.category === 'HOTEL_STAY') {
      return {
        category: 'HOTEL_STAY',
        businessSlug: business.slug,
        destination: selectedCity,
        checkInDate,
        checkOutDate,
        roomTypeId,
        roomCount,
        adults,
        children,
      };
    }
    if (business.category === 'RESTAURANT_TABLE') {
      return {
        category: 'RESTAURANT_TABLE',
        businessSlug: business.slug,
        destination: selectedCity,
        reservationDate,
        sessionId,
        partySize,
        seatingPreference,
      };
    }
    return {
      category: 'SALON_APPOINTMENT',
      businessSlug: business.slug,
      destination: selectedCity,
      serviceId,
      appointmentDate,
      appointmentTime,
      staffPreference,
    };
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmissionError(null);
    setPriceChangeNotice(null);

    const result = submitDemoBookingRequest(buildPayload(), {
      simulatePriceChanged,
      simulateSubmissionFailure,
    });

    if (result.ok) {
      setReceipt(result.receipt);
      return;
    }

    if (result.fieldErrors) {
      setFieldErrors(result.fieldErrors);
    }

    if (result.code === 'PRICE_CHANGED' && result.updatedEstimateMinor !== undefined) {
      setPriceChangeNotice({
        message: result.message,
        updatedMinor: result.updatedEstimateMinor,
      });
      setSimulatePriceChanged(false); // Allow immediate resubmit after reviewing
      return;
    }

    setSubmissionError(result.message);
  }

  // Compute live review summary
  const hotelNights = calculateHotelNights(checkInDate, checkOutDate);
  const selectedRoom =
    business.category === 'HOTEL_STAY'
      ? business.roomTypes.find((r) => r.id === roomTypeId)
      : undefined;
  const selectedSession =
    business.category === 'RESTAURANT_TABLE'
      ? business.sessions.find((s) => s.id === sessionId)
      : undefined;
  const selectedService =
    business.category === 'SALON_APPOINTMENT'
      ? business.services.find((s) => s.id === serviceId)
      : undefined;

  const estimatedTotalMinor =
    business.category === 'HOTEL_STAY'
      ? (selectedRoom?.nightlyRate.amountMinor ?? 0) * Math.max(hotelNights, 1) * roomCount
      : business.category === 'RESTAURANT_TABLE'
        ? (selectedSession?.reservationCharge.amountMinor ?? 0)
        : (selectedService?.price.amountMinor ?? 0);

  return (
    <div>
      <SiteHeader selectedCity={selectedCity} />

      <main id="main-content" style={{ maxWidth: '1040px', margin: '0 auto', padding: '28px 16px' }}>
        <div style={{ marginBottom: '16px' }}>
          <Link
            href={`/business/${business.slug}?${searchParams.toString()}`}
            style={{ color: 'var(--bk-primary)', fontWeight: 600 }}
          >
            ← Back to {business.name}
          </Link>
        </div>

        <div style={{ marginBottom: '20px' }}>
          <StatusBadge tone="demo" label={`${business.category} · Demo request review`} />
          <h1 style={{ margin: '10px 0 6px', fontSize: '1.75rem', fontWeight: 800 }}>
            Review &amp; send booking request
          </h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            {business.name} ({business.branchName}) · {business.locality}, {business.city}
          </p>
        </div>

        {receipt ? (
          <section
            aria-label="Demo booking request receipt"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '2px solid var(--bk-primary)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <StatusBadge tone="requested" label={receipt.statusLabel} />
              <StatusBadge tone="demo" label={`Ref: ${receipt.demoReference}`} />
            </div>

            <h2 style={{ margin: 0, fontSize: '1.375rem' }}>
              Demo request submitted for {receipt.businessName}
            </h2>

            <ul style={{ margin: 0, paddingLeft: '20px', color: 'var(--bk-text)' }}>
              {receipt.summaryLines.map((line) => (
                <li key={line} style={{ marginBottom: '4px' }}>
                  {line}
                </li>
              ))}
            </ul>

            <PriceSummary
              items={[{ label: 'Estimated amount', amount: receipt.estimatedTotal }]}
              total={receipt.estimatedTotal}
              disclosure={receipt.priceBasisNote}
            />

            <p
              style={{
                margin: 0,
                padding: '12px',
                backgroundColor: 'var(--bk-surface-muted)',
                borderRadius: 'var(--bk-radius-sm)',
                fontSize: '0.875rem',
                color: 'var(--bk-accent)',
              }}
            >
              {receipt.notice}
            </p>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={() => setReceipt(null)}>
                Edit and test another request
              </Button>
              <Link href="/" className="bk-btn bk-btn--ghost">
                Return to homepage
              </Link>
            </div>
          </section>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              gap: '24px',
              alignItems: 'start',
            }}
          >
            {/* Left: Category-specific request form */}
            <form
              onSubmit={handleSubmit}
              noValidate
              style={{
                backgroundColor: 'var(--bk-surface)',
                border: '1px solid var(--bk-divider)',
                borderRadius: 'var(--bk-radius-md)',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                {business.category === 'HOTEL_STAY'
                  ? 'Stay details'
                  : business.category === 'RESTAURANT_TABLE'
                    ? 'Table reservation details'
                    : 'Appointment details'}
              </h2>

              {submissionError ? (
                <ErrorState title="Could not submit demo request" message={submissionError} />
              ) : null}

              {priceChangeNotice ? (
                <div
                  role="alert"
                  style={{
                    backgroundColor: 'var(--bk-status-requested-bg)',
                    border: '1px solid var(--bk-status-requested-border)',
                    borderRadius: 'var(--bk-radius-sm)',
                    padding: '14px',
                    color: 'var(--bk-status-requested-fg)',
                  }}
                >
                  <strong>Price updated:</strong> {priceChangeNotice.message} Updated estimate:{' '}
                  <strong>{formatInrFromPaise(priceChangeNotice.updatedMinor)}</strong>.
                </div>
              ) : null}

              {business.category === 'HOTEL_STAY' ? (
                <>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
                      gap: '12px',
                    }}
                  >
                    <InputField
                      id="req-checkin"
                      label="Check-in date (local)"
                      type="date"
                      value={checkInDate}
                      onChange={(e) => setCheckInDate(e.target.value)}
                    />
                    <InputField
                      id="req-checkout"
                      label="Check-out date (local)"
                      type="date"
                      value={checkOutDate}
                      onChange={(e) => setCheckOutDate(e.target.value)}
                      error={fieldErrors.checkOutDate}
                    />
                  </div>

                  <SelectField
                    id="req-room-type"
                    label="Room type"
                    value={roomTypeId}
                    onChange={(e) => setRoomTypeId(e.target.value)}
                  >
                    {business.roomTypes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} — {formatInrFromPaise(r.nightlyRate.amountMinor)}/night
                      </option>
                    ))}
                  </SelectField>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))',
                      gap: '12px',
                    }}
                  >
                    <CounterControl
                      id="req-rooms"
                      label="Rooms"
                      value={roomCount}
                      min={1}
                      max={5}
                      onChange={setRoomCount}
                    />
                    <CounterControl
                      id="req-adults"
                      label="Adults"
                      value={adults}
                      min={1}
                      max={10}
                      onChange={setAdults}
                    />
                    <CounterControl
                      id="req-children"
                      label="Children"
                      value={children}
                      min={0}
                      max={6}
                      onChange={setChildren}
                    />
                  </div>
                </>
              ) : null}

              {business.category === 'RESTAURANT_TABLE' ? (
                <>
                  <InputField
                    id="req-rest-date"
                    label="Reservation date"
                    type="date"
                    value={reservationDate}
                    onChange={(e) => setReservationDate(e.target.value)}
                    error={fieldErrors.reservationDate}
                  />

                  <SelectField
                    id="req-session"
                    label="Dining session"
                    value={sessionId}
                    onChange={(e) => setSessionId(e.target.value)}
                  >
                    {business.sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({s.timeWindow})
                      </option>
                    ))}
                  </SelectField>

                  <CounterControl
                    id="req-party-size"
                    label="Party size"
                    value={partySize}
                    min={1}
                    max={20}
                    onChange={setPartySize}
                  />

                  <SelectField
                    id="req-seating"
                    label="Seating preference (request only)"
                    value={seatingPreference}
                    onChange={(e) => setSeatingPreference(e.target.value)}
                    hint="Preferences are not guaranteed until confirmed by the restaurant."
                  >
                    {(selectedSession?.seatingOptions ?? ['No preference']).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </SelectField>
                </>
              ) : null}

              {business.category === 'SALON_APPOINTMENT' ? (
                <>
                  <SelectField
                    id="req-service"
                    label="Service"
                    value={serviceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setServiceId(nextId);
                      const nextSvc = business.services.find((s) => s.id === nextId);
                      if (nextSvc && nextSvc.eligibleStaff[0]) {
                        setStaffPreference(nextSvc.eligibleStaff[0]);
                      }
                    }}
                  >
                    {business.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.durationMinutes} min) — {formatInrFromPaise(s.price.amountMinor)}
                      </option>
                    ))}
                  </SelectField>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
                      gap: '12px',
                    }}
                  >
                    <InputField
                      id="req-salon-date"
                      label="Appointment date"
                      type="date"
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      error={fieldErrors.appointmentDate}
                    />
                    <SelectField
                      id="req-salon-time"
                      label="Preferred time (IST)"
                      value={appointmentTime}
                      onChange={(e) => setAppointmentTime(e.target.value)}
                      error={fieldErrors.appointmentTime}
                    >
                      <option value="10:30">10:30 IST</option>
                      <option value="11:00">11:00 IST</option>
                      <option value="12:30">12:30 IST</option>
                      <option value="16:00">16:00 IST</option>
                      <option value="18:00">18:00 IST</option>
                    </SelectField>
                  </div>

                  <SelectField
                    id="req-staff"
                    label="Eligible staff preference (not yet allocated)"
                    value={staffPreference}
                    onChange={(e) => setStaffPreference(e.target.value)}
                    hint="Staff allocation is secured only when the salon confirms your request."
                  >
                    {(selectedService?.eligibleStaff ?? ['Any available stylist']).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </SelectField>
                </>
              ) : null}

              {/* Developer / QA edge-state simulation controls */}
              <details
                style={{
                  backgroundColor: 'var(--bk-canvas)',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-sm)',
                  padding: '10px 12px',
                  fontSize: '0.875rem',
                }}
              >
                <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                  Preview recoverable edge states (Demo QA)
                </summary>
                <div style={{ display: 'grid', gap: '8px', marginTop: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="checkbox"
                      checked={simulatePriceChanged}
                      onChange={(e) => setSimulatePriceChanged(e.target.checked)}
                    />
                    Simulate changed price on submit
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="checkbox"
                      checked={simulateSubmissionFailure}
                      onChange={(e) => setSimulateSubmissionFailure(e.target.checked)}
                    />
                    Simulate submission failure (preserves inputs)
                  </label>
                </div>
              </details>

              <Button type="submit" variant="primary" style={{ width: '100%' }}>
                Send booking request
              </Button>
            </form>

            {/* Right: Live Summary & Terms */}
            <aside style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <PriceSummary
                title="Request review summary"
                items={
                  business.category === 'HOTEL_STAY'
                    ? [
                        {
                          label: `${hotelNights > 0 ? hotelNights : 0} ${hotelNights === 1 ? 'night' : 'nights'} × ${roomCount} ${roomCount === 1 ? 'room' : 'rooms'} (${selectedRoom?.name ?? 'Room'})`,
                          amount: { currency: 'INR', amountMinor: estimatedTotalMinor },
                        },
                      ]
                    : business.category === 'RESTAURANT_TABLE'
                      ? [
                          {
                            label: `${selectedSession?.label ?? 'Session'} (${partySize} guests)`,
                            amount: { currency: 'INR', amountMinor: estimatedTotalMinor },
                          },
                        ]
                      : [
                          {
                            label: `${selectedService?.name ?? 'Service'} (${selectedService?.durationMinutes ?? 0} min)`,
                            amount: { currency: 'INR', amountMinor: estimatedTotalMinor },
                          },
                        ]
                }
                total={{ currency: 'INR', amountMinor: estimatedTotalMinor }}
                disclosure={
                  business.category === 'HOTEL_STAY'
                    ? `${business.taxDisclosure} Check-in ${business.checkInTime}, check-out ${business.checkOutTime}.`
                    : business.category === 'RESTAURANT_TABLE'
                      ? `${selectedSession?.minSpendNote ?? ''} Meal ordering is separate.`
                      : `${selectedService?.priceKind === 'FIXED' ? 'Fixed service estimate' : 'Starting price'}. Direct payment at venue.`
                }
              />

              <div
                style={{
                  backgroundColor: 'var(--bk-surface)',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-md)',
                  padding: '16px',
                  fontSize: '0.875rem',
                  color: 'var(--bk-text-secondary)',
                }}
              >
                <strong style={{ display: 'block', color: 'var(--bk-text)', marginBottom: '6px' }}>
                  Terms before you send
                </strong>
                <p style={{ margin: '0 0 6px' }}>{business.bookingTerms}</p>
                <p style={{ margin: 0 }}>{business.cancellationTerms}</p>
              </div>
            </aside>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
