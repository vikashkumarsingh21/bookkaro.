export interface ResponseWindowInterval {
  /** Local minutes from midnight [0..1440) */
  startMinute: number;
  endMinute: number;
}

export interface StaffedResponsePolicy {
  timeZone: string;
  staffedResponseMinutes: number;
  cutoffMinutesBeforeStart: number;
  /** Map of weekday 0 (Sun)..6 (Sat) to local staffed response intervals */
  weeklyResponseWindows: Record<number, ResponseWindowInterval[]>;
  /** Set of YYYY-MM-DD local dates that are closed for responses */
  closedDates?: Set<string>;
}

function getLocalParts(utcMs: number, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date(utcMs));
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  return {
    dateStr,
    weekday: weekdayMap[map.weekday ?? 'Mon'] ?? 1,
    minuteOfDay: hour * 60 + minute,
  };
}

/**
 * Calculates the staffed response deadline by advancing only through open response intervals
 * in the branch's IANA timezone, skipping closed intervals and closed dates.
 * Rejects if no valid response window completes before `appointmentStart - cutoffMinutesBeforeStart`.
 */
export function calculateStaffedResponseDeadline(
  requestedAtUtc: Date,
  appointmentStartUtc: Date,
  policy: StaffedResponsePolicy,
): Date {
  if (policy.staffedResponseMinutes <= 0) {
    throw new Error('staffedResponseMinutes must be positive.');
  }

  const cutoffMs =
    appointmentStartUtc.getTime() - policy.cutoffMinutesBeforeStart * 60 * 1000;
  let cursorMs = requestedAtUtc.getTime();
  let remainingMinutes = policy.staffedResponseMinutes;

  // Guard against infinite loops if response calendar has no open windows within 14 days
  const maxSearchMs = cursorMs + 14 * 24 * 60 * 60 * 1000;

  while (remainingMinutes > 0 && cursorMs < maxSearchMs) {
    const local = getLocalParts(cursorMs, policy.timeZone);
    if (!policy.closedDates?.has(local.dateStr)) {
      const intervals = policy.weeklyResponseWindows[local.weekday] ?? [];
      const active = intervals.find(
        (iv) => local.minuteOfDay >= iv.startMinute && local.minuteOfDay < iv.endMinute,
      );
      if (active) {
        const availableInWindow = active.endMinute - local.minuteOfDay;
        const consume = Math.min(remainingMinutes, availableInWindow);
        cursorMs += consume * 60 * 1000;
        remainingMinutes -= consume;
        continue;
      }
    }
    // Advance by 15 minutes (or 1 minute near boundary) to next staffed interval
    cursorMs += 60 * 1000;
  }

  if (remainingMinutes > 0) {
    throw new Error('No staffed response window available in configured calendar.');
  }

  if (cursorMs > cutoffMs) {
    throw new Error('Response deadline would exceed the configured cutoff before appointment start.');
  }

  return new Date(cursorMs);
}
