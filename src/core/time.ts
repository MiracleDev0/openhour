// Time-zone maths. Opening hours are wall-clock minutes in the business's zone;
// everything stored is an instant in UTC. Never use the server's local time.
import { Temporal } from "temporal-polyfill";

/** A calendar date with no zone, "YYYY-MM-DD". */
export type PlainDate = string;

/** Minutes after midnight, 0–1440. 540 = 09:00. */
export type WallMinutes = number;

const MINUTES_PER_DAY = 24 * 60;

/** "09:00" → 540; "24:00" → 1440 (end of day). Null if not a valid time. */
export function parseTime(value: string): WallMinutes | null {
  const match = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes <= MINUTES_PER_DAY ? minutes : null;
}

/** 540 → "09:00". */
export function formatTime(minutes: WallMinutes): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function isValidTimeZone(zone: string): boolean {
  try {
    Temporal.Now.zonedDateTimeISO(zone);
    return true;
  } catch {
    return false;
  }
}

/**
 * The instant at which a wall-clock time occurs on a date in a zone.
 * 1440 means midnight at the end of that date. Times skipped by a clock change
 * move forward; repeated times take the earlier occurrence.
 */
export function wallClockToInstant(
  date: PlainDate,
  minutes: WallMinutes,
  zone: string,
): Date {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MINUTES_PER_DAY) {
    throw new RangeError(`Expected 0–1440 minutes, got ${minutes}`);
  }
  const day = Temporal.PlainDate.from(date);
  // Temporal's default ("compatible") disambiguation gives exactly the rule above.
  const zoned =
    minutes === MINUTES_PER_DAY
      ? day.add({ days: 1 }).toZonedDateTime({ timeZone: zone })
      : day.toZonedDateTime({
          timeZone: zone,
          plainTime: { hour: Math.floor(minutes / 60), minute: minutes % 60 },
        });
  return new Date(zoned.epochMilliseconds);
}

/** The date and wall-clock minutes an instant falls on in a zone. */
export function instantToWallClock(
  instant: Date,
  zone: string,
): { date: PlainDate; minutes: WallMinutes } {
  const zoned = Temporal.Instant.fromEpochMilliseconds(
    instant.getTime(),
  ).toZonedDateTimeISO(zone);
  return {
    date: zoned.toPlainDate().toString(),
    minutes: zoned.hour * 60 + zoned.minute,
  };
}

/** Today's date in a zone. */
export function todayIn(zone: string, now: Date = new Date()): PlainDate {
  return instantToWallClock(now, zone).date;
}

/**
 * Whole days from `from` to `to`, both inclusive, as a half-open UTC period:
 * from the start of `from` to the start of the day after `to`, in the zone.
 */
export function wholeDaysToPeriod(
  from: PlainDate,
  to: PlainDate,
  zone: string,
): { start: Date; end: Date } {
  const start = Temporal.PlainDate.from(from);
  const endExclusive = Temporal.PlainDate.from(to).add({ days: 1 });
  if (Temporal.PlainDate.compare(endExclusive, start) <= 0) {
    throw new RangeError(
      `Time off must end on or after it starts (${from} → ${to})`,
    );
  }
  return {
    start: new Date(
      start.toZonedDateTime({ timeZone: zone }).epochMilliseconds,
    ),
    end: new Date(
      endExclusive.toZonedDateTime({ timeZone: zone }).epochMilliseconds,
    ),
  };
}

/** ISO weekday of a date: 1 = Monday … 7 = Sunday. */
export function weekdayOf(date: PlainDate): number {
  return Temporal.PlainDate.from(date).dayOfWeek;
}

/**
 * The days a whole-day period covers, both inclusive: the reverse of
 * `wholeDaysToPeriod`.
 */
export function periodToWholeDays(
  period: { start: Date; end: Date },
  zone: string,
): { from: PlainDate; to: PlainDate } {
  const from = instantToWallClock(period.start, zone).date;
  const end = instantToWallClock(period.end, zone);
  // An end at midnight belongs to the day before; anything later is that day.
  const to =
    end.minutes === 0
      ? Temporal.PlainDate.from(end.date).subtract({ days: 1 }).toString()
      : end.date;
  return { from, to: to < from ? from : to };
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "2027-01-12" → "Tue 12 Jan". */
export function formatPlainDate(date: PlainDate): string {
  return dayFormat.format(new Date(`${date}T00:00:00Z`));
}

/** "2027-01-31" + 1 → "2027-02-01". */
export function addDays(date: PlainDate, days: number): PlainDate {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

/** An instant as wall-clock text in a zone: "10:30", "Tue 12 Jan, 10:30" or "Tuesday 12 January 2027". */
export function formatInstant(
  instant: Date,
  zone: string,
  style: "time" | "day-time" | "long" = "time",
): string {
  // Built from parts so the punctuation doesn't vary between ICU versions.
  const part = (options: Intl.DateTimeFormatOptions) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      ...options,
      timeZone: zone,
    }).formatToParts(instant);
    return (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value ?? "";
  };
  const t = part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const time = `${t("hour")}:${t("minute")}`;
  if (style === "time") return time;
  if (style === "day-time") {
    const d = part({ weekday: "short", day: "numeric", month: "short" });
    return `${d("weekday")} ${d("day")} ${d("month")}, ${time}`;
  }
  const d = part({
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return `${d("weekday")} ${d("day")} ${d("month")} ${d("year")}`;
}

/** "Africa/Lagos" → "Lagos", for "Times are in Lagos time". */
export const zoneCity = (zone: string) =>
  (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");
