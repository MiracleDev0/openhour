import { describe, expect, it } from "vitest";
import {
  computeAvailability,
  nearestSlots,
  type AvailabilityInput,
  type StaffAvailability,
} from "./availability";
import type { WeeklyHours } from "./hours";
import { instantToWallClock, wallClockToInstant } from "./time";

const LAGOS = "Africa/Lagos";
const LONDON = "Europe/London";

const h = (t: string) => {
  const [hh, mm] = t.split(":").map(Number);
  return hh * 60 + mm;
};

/** The same hours every day of the week. */
const everyDay = (...ranges: [string, string][]): WeeklyHours => {
  const day = ranges.map(([s, e]) => ({ start: h(s), end: h(e) }));
  return { 1: day, 2: day, 3: day, 4: day, 5: day, 6: day, 7: day };
};

const at = (date: string, time: string, zone = LAGOS) =>
  wallClockToInstant(date, h(time), zone);

const span = (date: string, from: string, to: string, zone = LAGOS) => ({
  start: at(date, from, zone),
  end: at(date, to, zone),
});

const person = (
  staffId: string,
  over: Partial<StaffAvailability> = {},
): StaffAvailability => ({
  staffId,
  hours: everyDay(["09:00", "18:00"]),
  timeOff: [],
  busy: [],
  ...over,
});

// 2027-01-11 is a Monday.
const MONDAY = "2027-01-11";

function input(over: Partial<AvailabilityInput> = {}): AvailabilityInput {
  return {
    zone: LAGOS,
    from: MONDAY,
    to: MONDAY,
    now: at("2027-01-10", "08:00"), // the day before
    service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 },
    policy: { slotIntervalMin: 30, minNoticeMin: 0, maxAdvanceDays: 60 },
    staff: [person("ada")],
    ...over,
  };
}

/** Local start times of a day's slots, e.g. ["09:00", "09:30"]. */
function times(
  result: ReturnType<typeof computeAvailability>,
  i = 0,
  zone = LAGOS,
) {
  return result[i].slots.map((s) => {
    const m = instantToWallClock(s.start, zone).minutes;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  });
}

describe("a plain working day", () => {
  it("offers every half hour where an hour-long service fits", () => {
    const [day] = computeAvailability(input());
    expect(day.open).toBe(true);
    expect(day.load).toBe(0);
    expect(day.slots).toHaveLength(17); // 09:00 … 17:00
    expect(times([day])[0]).toBe("09:00");
    expect(times([day]).at(-1)).toBe("17:00");
    expect(day.slots[0].end).toEqual(at(MONDAY, "10:00"));
    expect(day.slots[0].staffIds).toEqual(["ada"]);
  });

  it("counts start times from the start of each working period", () => {
    const result = computeAvailability(
      input({
        staff: [person("ada", { hours: everyDay(["09:10", "11:00"]) })],
      }),
    );
    expect(times(result)).toEqual(["09:10", "09:40"]);
  });

  it("keeps the appointment inside working hours around a break", () => {
    const result = computeAvailability(
      input({
        staff: [
          person("ada", {
            hours: everyDay(["09:00", "12:00"], ["13:00", "15:00"]),
          }),
        ],
      }),
    );
    expect(times(result)).toEqual([
      "09:00",
      "09:30",
      "10:00",
      "10:30",
      "11:00",
      "13:00",
      "13:30",
      "14:00",
    ]);
  });

  it("offers nothing on a closed day, and says it's closed", () => {
    const hours = everyDay(["09:00", "18:00"]);
    hours[1] = [];
    const [day] = computeAvailability(
      input({ staff: [person("ada", { hours })] }),
    );
    expect(day).toMatchObject({ open: false, load: 0, slots: [] });
  });

  it("rejects a zero-length service", () => {
    expect(() =>
      computeAvailability(
        input({
          service: { durationMin: 0, bufferBeforeMin: 0, bufferAfterMin: 0 },
        }),
      ),
    ).toThrow(RangeError);
  });
});

describe("existing bookings and buffers", () => {
  const booked = person("ada", { busy: [span(MONDAY, "10:00", "11:00")] });

  it("skips any start that would overlap a booking", () => {
    const result = computeAvailability(input({ staff: [booked] }));
    expect(times(result)).not.toContain("09:30");
    expect(times(result)).not.toContain("10:00");
    expect(times(result)).not.toContain("10:30");
    expect(times(result)).toContain("09:00"); // ends exactly as the booking starts
    expect(times(result)).toContain("11:00"); // starts exactly as it ends
  });

  it("keeps this service's clean-up time free too", () => {
    const result = computeAvailability(
      input({
        staff: [booked],
        service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 15 },
      }),
    );
    // 09:00–10:00 plus 15 minutes runs into the 10:00 booking.
    expect(times(result)).not.toContain("09:00");
    expect(times(result)).toContain("11:00");
  });

  it("keeps this service's set-up time free too", () => {
    const result = computeAvailability(
      input({
        staff: [booked],
        service: { durationMin: 60, bufferBeforeMin: 15, bufferAfterMin: 0 },
      }),
    );
    expect(times(result)).toContain("09:00");
    expect(times(result)).not.toContain("11:00"); // set-up would start at 10:45
    expect(times(result)).toContain("11:30");
  });

  it("respects other bookings' buffers, which arrive inside their busy time", () => {
    const withCleanUp = person("ada", {
      busy: [span(MONDAY, "10:00", "11:15")],
    });
    const result = computeAvailability(input({ staff: [withCleanUp] }));
    expect(times(result)).not.toContain("11:00");
    expect(times(result)).toContain("11:30");
  });

  it("lets buffers run outside working hours", () => {
    const result = computeAvailability(
      input({
        service: { durationMin: 60, bufferBeforeMin: 15, bufferAfterMin: 15 },
      }),
    );
    expect(times(result)[0]).toBe("09:00");
    expect(times(result).at(-1)).toBe("17:00");
  });

  it("reports how much of the day is taken", () => {
    const [day] = computeAvailability(input({ staff: [booked] }));
    expect(day.load).toBeCloseTo(1 / 9);
  });
});

describe("time off", () => {
  it("removes a whole day off", () => {
    const off = person("ada", {
      timeOff: [{ start: at(MONDAY, "00:00"), end: at("2027-01-12", "00:00") }],
    });
    const [day] = computeAvailability(input({ staff: [off] }));
    expect(day.slots).toEqual([]);
    expect(day.open).toBe(true);
    expect(day.load).toBe(1);
  });

  it("removes part of a day", () => {
    const off = person("ada", { timeOff: [span(MONDAY, "12:00", "18:00")] });
    const result = computeAvailability(input({ staff: [off] }));
    expect(times(result).at(-1)).toBe("11:00");
  });
});

describe("notice and how far ahead", () => {
  it("offers nothing sooner than the minimum notice", () => {
    const result = computeAvailability(
      input({
        now: at(MONDAY, "10:10"),
        policy: { slotIntervalMin: 30, minNoticeMin: 120, maxAdvanceDays: 60 },
      }),
    );
    expect(times(result)[0]).toBe("12:30"); // 10:10 + 2h = 12:10
  });

  it("never offers a time that has passed, even with no notice", () => {
    const result = computeAvailability(input({ now: at(MONDAY, "09:01") }));
    expect(times(result)[0]).toBe("09:30");
  });

  it("stops after the last day customers may book", () => {
    const result = computeAvailability(
      input({
        now: at(MONDAY, "08:00"),
        from: MONDAY,
        to: "2027-01-14",
        policy: { slotIntervalMin: 30, minNoticeMin: 0, maxAdvanceDays: 2 },
      }),
    );
    expect(result.map((d) => [d.date, d.slots.length > 0, d.open])).toEqual([
      ["2027-01-11", true, true],
      ["2027-01-12", true, true],
      ["2027-01-13", true, true],
      ["2027-01-14", false, false],
    ]);
  });

  it("returns one entry per day in the range", () => {
    const result = computeAvailability(input({ to: "2027-01-17" }));
    expect(result.map((d) => d.date)).toEqual([
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
      "2027-01-17",
    ]);
  });
});

describe("anyone", () => {
  it("offers a time if anyone is free and lists who", () => {
    const result = computeAvailability(
      input({
        staff: [
          person("ada", { busy: [span(MONDAY, "10:00", "11:00")] }),
          person("bola", { hours: everyDay(["10:00", "12:00"]) }),
        ],
      }),
    );
    const slot = (t: string) =>
      result[0].slots.find(
        (s) => times([{ ...result[0], slots: [s] }])[0] === t,
      );
    expect(slot("09:00")?.staffIds).toEqual(["ada"]);
    expect(slot("10:00")?.staffIds).toEqual(["bola"]);
    expect(slot("13:00")?.staffIds).toEqual(["ada"]);
  });

  it("puts the least busy person first, keeping display order on a tie", () => {
    const result = computeAvailability(
      input({
        staff: [
          person("ada", { busy: [span(MONDAY, "16:00", "18:00")] }),
          person("bola"),
          person("chi"),
        ],
      }),
    );
    expect(result[0].slots[0].staffIds).toEqual(["bola", "chi", "ada"]);
  });

  it("averages how busy the day is across the team", () => {
    const [day] = computeAvailability(
      input({
        staff: [
          person("ada", { timeOff: [span(MONDAY, "09:00", "18:00")] }),
          person("bola"),
        ],
      }),
    );
    expect(day.load).toBe(0.5);
  });

  it("offers nothing when nobody does the service", () => {
    const [day] = computeAvailability(input({ staff: [] }));
    expect(day).toMatchObject({ open: false, slots: [] });
  });
});

describe("clock changes (Europe/London)", () => {
  const london = (over: Partial<AvailabilityInput>) =>
    input({
      zone: LONDON,
      now: at("2026-03-01", "08:00", LONDON),
      staff: [person("ada", { hours: everyDay(["09:00", "17:00"]) })],
      ...over,
    });

  it("keeps a 09:00 opening at 09:00 local on both sides of the spring change", () => {
    // Clocks go forward at 01:00 on Sunday 29 March 2026.
    const result = computeAvailability(
      london({ from: "2026-03-28", to: "2026-03-30" }),
    );
    for (let i = 0; i < 3; i++)
      expect(times(result, i, LONDON)[0]).toBe("09:00");
    expect(result[0].slots[0].start.toISOString()).toBe(
      "2026-03-28T09:00:00.000Z",
    );
    expect(result[2].slots[0].start.toISOString()).toBe(
      "2026-03-30T08:00:00.000Z",
    );
    expect(result[0].slots).toHaveLength(result[2].slots.length);
  });

  it("keeps it at 09:00 across the autumn change", () => {
    // Clocks go back at 02:00 on Sunday 25 October 2026.
    const result = computeAvailability(
      london({
        now: at("2026-10-01", "08:00", LONDON),
        from: "2026-10-24",
        to: "2026-10-26",
      }),
    );
    expect(result[0].slots[0].start.toISOString()).toBe(
      "2026-10-24T08:00:00.000Z",
    );
    expect(result[2].slots[0].start.toISOString()).toBe(
      "2026-10-26T09:00:00.000Z",
    );
  });

  it("offers real hours across the missing hour, not wall-clock ones", () => {
    // Open 00:00–04:00 on the spring-forward night: only three real hours.
    const result = computeAvailability(
      london({
        from: "2026-03-29",
        to: "2026-03-29",
        staff: [person("ada", { hours: everyDay(["00:00", "04:00"]) })],
        policy: { slotIntervalMin: 60, minNoticeMin: 0, maxAdvanceDays: 60 },
      }),
    );
    expect(times(result, 0, LONDON)).toEqual(["00:00", "02:00", "03:00"]);
  });

  it("offers the repeated hour once each time it happens in autumn", () => {
    // Open 00:00–03:00 on the fall-back night: four real hours.
    const result = computeAvailability(
      london({
        now: at("2026-10-01", "08:00", LONDON),
        from: "2026-10-25",
        to: "2026-10-25",
        staff: [person("ada", { hours: everyDay(["00:00", "03:00"]) })],
        policy: { slotIntervalMin: 60, minNoticeMin: 0, maxAdvanceDays: 60 },
      }),
    );
    expect(times(result, 0, LONDON)).toEqual([
      "00:00",
      "01:00",
      "01:00",
      "02:00",
    ]);
  });
});

describe("nearestSlots", () => {
  it("picks the closest free times to the one that was taken, in order", () => {
    const days = computeAvailability(
      input({
        staff: [person("ada", { busy: [span(MONDAY, "10:00", "12:00")] })],
      }),
    );
    const picked = nearestSlots(days, at(MONDAY, "10:30"), 3).map(
      (s) => instantToWallClock(s.start, LAGOS).minutes / 60,
    );
    // 09:00 and 12:00 are 1.5h away, 12:30 is 2h; 09:30 would run into 10:00.
    expect(picked).toEqual([9, 12, 12.5]);
  });

  it("never offers the taken time itself", () => {
    const days = computeAvailability(input());
    const picked = nearestSlots(days, at(MONDAY, "09:00"), 2);
    expect(picked.map((s) => s.start)).toEqual([
      at(MONDAY, "09:30"),
      at(MONDAY, "10:00"),
    ]);
  });
});
