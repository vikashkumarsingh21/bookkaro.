import type { StaffedResponsePolicy } from './deadline.js';

export type StoredResponsePolicy = Omit<StaffedResponsePolicy, 'timeZone' | 'closedDates'> & {
  closedDates?: string[];
};
export function validateResponsePolicy(policy: StoredResponsePolicy) {
  if (
    !policy ||
    !Number.isSafeInteger(policy.staffedResponseMinutes) ||
    policy.staffedResponseMinutes < 1 ||
    !Number.isSafeInteger(policy.cutoffMinutesBeforeStart) ||
    policy.cutoffMinutesBeforeStart < 0
  )
    throw Error('Enter a positive response budget and a nonnegative booking cutoff in minutes.');
  if (
    !policy.weeklyResponseWindows ||
    typeof policy.weeklyResponseWindows !== 'object' ||
    !Object.keys(policy.weeklyResponseWindows).every((k) => /^[0-6]$/.test(k))
  )
    throw Error('Invalid response weekdays.');
  let open = false;
  for (const intervals of Object.values(policy.weeklyResponseWindows)) {
    if (!Array.isArray(intervals)) throw Error('Invalid response intervals.');
    for (const iv of intervals) {
      if (
        !iv ||
        !Number.isInteger(iv.startMinute) ||
        !Number.isInteger(iv.endMinute) ||
        iv.startMinute < 0 ||
        iv.endMinute > 1440 ||
        iv.startMinute >= iv.endMinute
      )
        throw Error('Invalid staffed interval.');
      open = true;
    }
  }
  if (!open) throw Error('Configure at least one staffed response interval.');
  if (
    policy.closedDates &&
    (!Array.isArray(policy.closedDates) ||
      !policy.closedDates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  )
    throw Error('Use local calendar dates for closed dates.');
}
