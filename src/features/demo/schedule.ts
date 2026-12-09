// A lived-in calendar for a demo business: three weeks of past bookings and
// two weeks ahead, never overlapping for one person. Pure and seeded, so the
// same day always gives the same calendar, and tests can check it.
import { addDays, parseTime, weekdayOf, type PlainDate } from "@/core/time";
import { SURNAMES, type DemoBusiness } from "./data";

export type PlannedBooking = {
  /** 0 the owner, 1 the manager, then the staff in order. */
  person: number;
  service: number;
  date: PlainDate;
  /** Wall-clock minutes from midnight, in the business's zone. */
  startMin: number;
  endMin: number;
  status: "confirmed" | "completed" | "no_show" | "cancelled";
  channel: "online" | "walk_in" | "phone";
  /** Indexes into the business's first names and SURNAMES. */
  customer: { first: number; surname: number };
  /** Days before the appointment it was booked. */
  bookedDaysBefore: number;
};

/** A small fast PRNG (mulberry32), seeded from text. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PAST_DAYS = 21;
export const FUTURE_DAYS = 14;

/** Everyone who can be booked: the owner, the manager, then the staff. */
export const peopleOf = (biz: DemoBusiness) => [
  biz.owner,
  biz.manager,
  ...biz.staff,
];

/** Who is off which day (a staff member's holiday next week). */
export function daysOffFor(
  today: PlainDate,
): { person: number; date: PlainDate }[] {
  return [
    { person: 3, date: addDays(today, 6) },
    { person: 3, date: addDays(today, 7) },
  ];
}

/** How full a day is: busier in the past, thinning out further ahead. */
function fillFor(offset: number) {
  if (offset < 0) return 0.75;
  if (offset === 0) return 0.65;
  return Math.max(0.15, 0.6 - offset * 0.035);
}

export function planDemoBookings(
  biz: DemoBusiness,
  { today, nowMin }: { today: PlainDate; nowMin: number },
): PlannedBooking[] {
  const rand = seededRandom(`${biz.slug}:${today}`);
  const pick = <T>(items: readonly T[]) =>
    items[Math.floor(rand() * items.length)];
  const people = peopleOf(biz);
  const off = daysOffFor(today);
  const step = biz.slotIntervalMin;
  const roundUp = (m: number) => Math.ceil(m / step) * step;

  const out: PlannedBooking[] = [];
  for (let offset = -PAST_DAYS; offset <= FUTURE_DAYS; offset++) {
    const date = addDays(today, offset);
    const weekday = weekdayOf(date);
    people.forEach((person, p) => {
      if (off.some((o) => o.person === p && o.date === date)) return;
      const services = biz.services
        .map((s, i) => ({ s, i }))
        .filter(
          ({ s }) => !person.services || person.services.includes(s.name),
        );
      for (const [day, from, to] of person.hours) {
        if (day !== weekday) continue;
        const open = parseTime(from)!;
        const close = parseTime(to)!;
        let cursor = open;
        while (cursor < close) {
          if (rand() > fillFor(offset)) {
            cursor += Math.max(step, 30);
            continue;
          }
          const fits = services.filter(
            ({ s }) => cursor + s.durationMin <= close,
          );
          if (!fits.length) break;
          const { s, i } = pick(fits);
          const endMin = cursor + s.durationMin;
          const past = offset < 0 || (offset === 0 && endMin <= nowMin);
          const r = rand();
          const status: PlannedBooking["status"] = past
            ? r < 0.85
              ? "completed"
              : r < 0.91
                ? "no_show"
                : "cancelled"
            : r < 0.06
              ? "cancelled"
              : "confirmed";
          const c = rand();
          // Walk-ins only happen on the day.
          const channel: PlannedBooking["channel"] =
            c < 0.65 ? "online" : c < 0.85 && offset <= 0 ? "walk_in" : "phone";
          out.push({
            person: p,
            service: i,
            date,
            startMin: cursor,
            endMin,
            status,
            channel,
            customer: {
              first: Math.floor(rand() * biz.customers.length),
              surname: Math.floor(rand() * SURNAMES.length),
            },
            bookedDaysBefore:
              channel === "walk_in" ? 0 : 1 + Math.floor(rand() * 10),
          });
          cursor = roundUp(endMin + (s.bufferAfterMin ?? 0));
        }
      }
    });
  }
  return out;
}
