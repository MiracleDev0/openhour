// Where things sit on the dashboard's day diary: which hours to show, and
// each booking's offset and height in minutes from the top.
import type { TimeRange } from "./hours";
import { instantToWallClock, type PlainDate } from "./time";

/** Shown when nobody works that day and nothing is booked. */
const DEFAULT_RANGE: TimeRange = { start: 9 * 60, end: 17 * 60 };

/**
 * The hours to draw: opening hours for the day, stretched to fit any
 * booking outside them, in whole hours.
 */
export function diaryRange(
  open: readonly TimeRange[],
  booked: readonly TimeRange[],
): TimeRange {
  const all = [...open, ...booked];
  if (!all.length) return DEFAULT_RANGE;
  const start = Math.min(...all.map((r) => r.start));
  const end = Math.max(...all.map((r) => r.end));
  return {
    start: Math.floor(start / 60) * 60,
    end: Math.min(1440, Math.ceil(end / 60) * 60),
  };
}

/** A booking's wall-clock minutes on `day`, cut off at midnight either side. */
export function minutesOnDay(
  startsAt: Date,
  endsAt: Date,
  day: PlainDate,
  zone: string,
): TimeRange {
  const s = instantToWallClock(startsAt, zone);
  const e = instantToWallClock(endsAt, zone);
  return {
    start: s.date < day ? 0 : s.minutes,
    end: e.date > day ? 1440 : e.minutes,
  };
}

/** The hour lines to draw: 9:00, 10:00, … up to the end. */
export function hourMarks(range: TimeRange): number[] {
  const marks: number[] = [];
  for (let m = range.start; m <= range.end; m += 60) marks.push(m);
  return marks;
}
