// Weekly opening hours: for each ISO weekday (1 = Monday … 7 = Sunday), zero or
// more ranges of wall-clock minutes. An empty list means closed that day.
import { formatTime, type WallMinutes } from "./time";

export type TimeRange = { start: WallMinutes; end: WallMinutes };
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type WeeklyHours = Record<Weekday, TimeRange[]>;

export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export const WEEKDAY_NAMES: Record<Weekday, { short: string; long: string }> = {
  1: { short: "Mon", long: "Monday" },
  2: { short: "Tue", long: "Tuesday" },
  3: { short: "Wed", long: "Wednesday" },
  4: { short: "Thu", long: "Thursday" },
  5: { short: "Fri", long: "Friday" },
  6: { short: "Sat", long: "Saturday" },
  7: { short: "Sun", long: "Sunday" },
};

/** Monday to Saturday, 09:00–18:00: the default the plan's onboarding offers. */
export function defaultWeeklyHours(): WeeklyHours {
  const open: TimeRange[] = [{ start: 9 * 60, end: 18 * 60 }];
  return {
    1: [...open],
    2: [...open],
    3: [...open],
    4: [...open],
    5: [...open],
    6: [...open],
    7: [],
  };
}

/** A problem with one day's hours, phrased so the owner knows how to fix it. */
export type HoursProblem = { weekday: Weekday; message: string };

export function validateWeeklyHours(hours: WeeklyHours): HoursProblem[] {
  const problems: HoursProblem[] = [];
  for (const weekday of WEEKDAYS) {
    const day = WEEKDAY_NAMES[weekday].long;
    const ranges = [...hours[weekday]].sort((a, b) => a.start - b.start);
    for (const r of ranges) {
      if (
        !Number.isInteger(r.start) ||
        !Number.isInteger(r.end) ||
        r.start < 0 ||
        r.end > 1440
      ) {
        problems.push({
          weekday,
          message: `${day}: use times between 00:00 and 24:00.`,
        });
      } else if (r.end <= r.start) {
        problems.push({
          weekday,
          message: `${day}: closing time (${formatTime(r.end)}) must be after opening time (${formatTime(r.start)}).`,
        });
      }
    }
    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i].start < ranges[i - 1].end) {
        problems.push({
          weekday,
          message: `${day}: ${formatTime(ranges[i - 1].start)}–${formatTime(ranges[i - 1].end)} and ${formatTime(ranges[i].start)}–${formatTime(ranges[i].end)} overlap.`,
        });
      }
    }
  }
  return problems;
}

export function isOpenAnyDay(hours: WeeklyHours): boolean {
  return WEEKDAYS.some((d) => hours[d].length > 0);
}

/** Rows for availability_rule. */
export function toRules(hours: WeeklyHours) {
  return WEEKDAYS.flatMap((weekday) =>
    [...hours[weekday]]
      .sort((a, b) => a.start - b.start)
      .map((r) => ({ weekday, startMin: r.start, endMin: r.end })),
  );
}

export function fromRules(
  rules: readonly { weekday: number; startMin: number; endMin: number }[],
): WeeklyHours {
  const hours: WeeklyHours = {
    1: [],
    2: [],
    3: [],
    4: [],
    5: [],
    6: [],
    7: [],
  };
  for (const r of rules) {
    if (r.weekday >= 1 && r.weekday <= 7) {
      hours[r.weekday as Weekday].push({ start: r.startMin, end: r.endMin });
    }
  }
  for (const d of WEEKDAYS) hours[d].sort((a, b) => a.start - b.start);
  return hours;
}

/** Consecutive days that share the same hours, e.g. Mon–Fri 09:00–18:00. */
export type HoursGroup = {
  /** "Mon–Fri", or "Sat" for a single day. */
  days: string;
  /** "09:00–18:00", "09:00–12:00, 13:00–17:00", or null when closed. */
  times: string | null;
};

/** The week as groups of consecutive days with the same hours. */
export function groupHours(hours: WeeklyHours): HoursGroup[] {
  const key = (d: Weekday) =>
    hours[d].length === 0
      ? null
      : [...hours[d]]
          .sort((a, b) => a.start - b.start)
          .map((r) => `${formatTime(r.start)}–${formatTime(r.end)}`)
          .join(", ");

  const groups: { from: Weekday; to: Weekday; times: string | null }[] = [];
  for (const d of WEEKDAYS) {
    const times = key(d);
    const last = groups.at(-1);
    if (last && last.times === times && last.to === d - 1) last.to = d;
    else groups.push({ from: d, to: d, times });
  }
  return groups.map((g) => ({
    days:
      g.from === g.to
        ? WEEKDAY_NAMES[g.from].short
        : `${WEEKDAY_NAMES[g.from].short}–${WEEKDAY_NAMES[g.to].short}`,
    times: g.times,
  }));
}

/**
 * Plain one-line summary, for tight spots like a list row:
 * "Mon–Fri 09:00–18:00 · Sat 10:00–16:00 · Sun closed".
 */
export function summarizeHours(hours: WeeklyHours): string {
  if (!isOpenAnyDay(hours)) return "Closed every day";
  return groupHours(hours)
    .map((g) => `${g.days} ${g.times ?? "closed"}`)
    .join(" · ");
}

/** Merge overlapping or touching ranges into the fewest ranges. */
export function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const out: TimeRange[] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** When the business as a whole is open: any staff member working. */
export function unionHours(all: readonly WeeklyHours[]): WeeklyHours {
  const out = {} as WeeklyHours;
  for (const d of WEEKDAYS) out[d] = mergeRanges(all.flatMap((h) => h[d]));
  return out;
}
