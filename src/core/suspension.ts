// A staff member's suspension: from an instant, until another or until lifted.

export type Suspension = { from: Date; until: Date | null };

/** Stands in for "until lifted" where a definite end is needed. */
export const FAR_FUTURE = new Date("9999-12-31T00:00:00Z");

/** The suspension stored on a staff row, if any. */
export function suspensionOf(row: {
  suspendedFrom: Date | null;
  suspendedUntil: Date | null;
}): Suspension | null {
  return row.suspendedFrom
    ? { from: row.suspendedFrom, until: row.suspendedUntil }
    : null;
}

/** Whether it applies at `now`. */
export function isSuspendedAt(s: Suspension | null, now: Date): boolean {
  if (!s) return false;
  const t = now.getTime();
  return s.from.getTime() <= t && (!s.until || t < s.until.getTime());
}

/** Whether it has ended, so it's only history. */
export function hasEnded(s: Suspension | null, now: Date): boolean {
  return !!s?.until && s.until.getTime() <= now.getTime();
}

/** As a period, for availability: an open end runs to FAR_FUTURE. */
export function suspensionPeriod(s: Suspension): { start: Date; end: Date } {
  return { start: s.from, end: s.until ?? FAR_FUTURE };
}

export type SuspensionDates =
  | { ok: true; from: string; until: string | null }
  | { ok: false; errors: { from?: string; until?: string } };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The dates typed into the suspend form, checked: `from` is today or later,
 * and `until`, if given, is the last day and not before `from`. Dates are
 * "YYYY-MM-DD", so they compare as text.
 */
export function checkSuspensionDates(
  input: { from: string; until: string },
  today: string,
): SuspensionDates {
  const from = input.from.trim();
  const until = input.until.trim();
  if (!DATE.test(from)) return { ok: false, errors: { from: "Pick a date" } };
  if (from < today)
    return { ok: false, errors: { from: "Pick today or a later day" } };
  if (!until) return { ok: true, from, until: null };
  if (!DATE.test(until))
    return { ok: false, errors: { until: "Pick a date, or leave it empty" } };
  if (until < from)
    return { ok: false, errors: { until: "Pick a day on or after the first" } };
  return { ok: true, from, until };
}
