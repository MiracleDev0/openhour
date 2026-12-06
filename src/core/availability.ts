// Which start times a customer can book. Pure: everything it needs is passed in,
// including "now", so it can be tested exhaustively.
//
// Rules (docs/plan.md §7.3):
// 1. Each staff member's weekly hours are wall-clock times in the business's
//    zone. They're expanded per day and converted to instants, so 09:00 stays
//    09:00 local on both sides of a clock change.
// 2. The appointment itself must sit inside working hours. Its buffers (set-up
//    and clean-up time) may run outside them, but nothing (the appointment or
//    its buffers) may overlap time off or another booking's blocked time.
// 3. Start times are offered every `slotIntervalMin`, counted from the start of
//    each working period, so times stay tidy (09:00, 09:30…).
// 4. Nothing sooner than the minimum notice, and no day further ahead than
//    `maxAdvanceDays` after today in the business's zone.
// 5. "Anyone": a start time is offered if any staff member is free, and lists
//    who is, least busy that day first.
import { WEEKDAYS, type Weekday, type WeeklyHours } from "./hours";
import {
  addDays,
  todayIn,
  wallClockToInstant,
  weekdayOf,
  type PlainDate,
} from "./time";

/** A half-open span of time [start, end). */
export type Interval = { start: Date; end: Date };

export type StaffAvailability = {
  staffId: string;
  hours: WeeklyHours;
  timeOff: readonly Interval[];
  /** Other bookings' blocked time, buffers included (held and confirmed only). */
  busy: readonly Interval[];
};

export type AvailabilityInput = {
  zone: string;
  /** First and last day to compute, both included. */
  from: PlainDate;
  to: PlainDate;
  now: Date;
  service: {
    durationMin: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
  };
  policy: {
    slotIntervalMin: number;
    minNoticeMin: number;
    maxAdvanceDays: number;
  };
  /** Only staff who offer the service and take bookings, in display order. */
  staff: readonly StaffAvailability[];
};

export type Slot = {
  start: Date;
  end: Date;
  /** Who can take it, least busy that day first. Never empty. */
  staffIds: string[];
};

export type DayAvailability = {
  date: PlainDate;
  /** Someone works this day at all (whether or not anything is left). */
  open: boolean;
  /** Share of working time already booked or off, 0–1, for the busy bar. */
  load: number;
  slots: Slot[];
};

const MINUTE = 60_000;

/** Half-open spans in epoch milliseconds, for cheap arithmetic. */
type Span = { start: number; end: number };

const toSpan = (i: Interval): Span => ({
  start: i.start.getTime(),
  end: i.end.getTime(),
});

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/** Total length of the parts of `spans` inside `within`, counting overlaps once. */
function coveredMs(spans: readonly Span[], within: readonly Span[]): number {
  let total = 0;
  for (const w of within) {
    const clipped = spans
      .map((s) => ({
        start: Math.max(s.start, w.start),
        end: Math.min(s.end, w.end),
      }))
      .filter((s) => s.end > s.start)
      .sort((a, b) => a.start - b.start);
    let cursor = w.start;
    for (const s of clipped) {
      const from = Math.max(s.start, cursor);
      if (s.end > from) {
        total += s.end - from;
        cursor = s.end;
      }
    }
  }
  return total;
}

/** One staff member's working periods on a date, as instants. */
function workingSpans(hours: WeeklyHours, date: PlainDate, zone: string) {
  const weekday = weekdayOf(date) as Weekday;
  if (!WEEKDAYS.includes(weekday)) return [];
  return hours[weekday]
    .map((r) => ({
      start: wallClockToInstant(date, r.start, zone).getTime(),
      end: wallClockToInstant(date, r.end, zone).getTime(),
    }))
    .filter((s) => s.end > s.start);
}

export function computeAvailability(
  input: AvailabilityInput,
): DayAvailability[] {
  const { zone, now, service, policy } = input;
  const duration = service.durationMin * MINUTE;
  const before = service.bufferBeforeMin * MINUTE;
  const after = service.bufferAfterMin * MINUTE;
  const step = policy.slotIntervalMin * MINUTE;
  if (duration <= 0 || step <= 0) {
    throw new RangeError("Duration and slot interval must be positive");
  }

  const earliest = now.getTime() + policy.minNoticeMin * MINUTE;
  const lastDay = addDays(todayIn(zone, now), policy.maxAdvanceDays);

  const staff = input.staff.map((s) => ({
    id: s.staffId,
    hours: s.hours,
    blocked: [...s.timeOff, ...s.busy].map(toSpan),
  }));

  const days: DayAvailability[] = [];
  for (let date = input.from; date <= input.to; date = addDays(date, 1)) {
    const bookable = date <= lastDay;
    let workMs = 0;
    let blockedMs = 0;
    // start time → staff free then, with how busy each is that day
    const byStart = new Map<number, { id: string; load: number }[]>();

    for (const person of staff) {
      const work = workingSpans(person.hours, date, zone);
      if (!work.length) continue;
      const personWork = work.reduce((t, w) => t + (w.end - w.start), 0);
      const personBlocked = coveredMs(person.blocked, work);
      workMs += personWork;
      blockedMs += personBlocked;
      if (!bookable) continue;
      const load = personBlocked / personWork;

      for (const w of work) {
        for (let start = w.start; start + duration <= w.end; start += step) {
          if (start < earliest) continue;
          const footprint = {
            start: start - before,
            end: start + duration + after,
          };
          if (person.blocked.some((b) => overlaps(b, footprint))) continue;
          const free = byStart.get(start) ?? [];
          free.push({ id: person.id, load });
          byStart.set(start, free);
        }
      }
    }

    const slots = [...byStart.entries()]
      .sort(([a], [b]) => a - b)
      .map(([start, free]) => ({
        start: new Date(start),
        end: new Date(start + duration),
        // A stable sort keeps display order between equally busy staff.
        staffIds: [...free].sort((a, b) => a.load - b.load).map((f) => f.id),
      }));

    days.push({
      date,
      open: workMs > 0 && bookable,
      load: workMs ? Math.min(1, blockedMs / workMs) : 0,
      slots,
    });
  }
  return days;
}

/**
 * The `count` free start times closest to `target`, earliest first, for
 * "Someone just booked 10:00. The nearest free times are 10:30 and 13:00".
 */
export function nearestSlots(
  days: readonly DayAvailability[],
  target: Date,
  count = 3,
): Slot[] {
  const t = target.getTime();
  return days
    .flatMap((d) => d.slots)
    .filter((s) => s.start.getTime() !== t)
    .sort(
      (a, b) =>
        Math.abs(a.start.getTime() - t) - Math.abs(b.start.getTime() - t) ||
        a.start.getTime() - b.start.getTime(),
    )
    .slice(0, count)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}
