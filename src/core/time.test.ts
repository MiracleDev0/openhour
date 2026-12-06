import { describe, expect, it } from "vitest";
import {
  addDays,
  formatInstant,
  formatPlainDate,
  formatTime,
  instantToWallClock,
  isValidTimeZone,
  parseTime,
  periodToWholeDays,
  todayIn,
  wallClockToInstant,
  weekdayOf,
  wholeDaysToPeriod,
} from "./time";

describe("parseTime / formatTime", () => {
  it.each([
    ["09:00", 540],
    ["00:00", 0],
    ["18:30", 1110],
    ["24:00", 1440],
  ])("%s ↔ %i", (text, minutes) => {
    expect(parseTime(text)).toBe(minutes);
    expect(formatTime(minutes)).toBe(text);
  });

  it.each(["9:00", "24:01", "25:00", "12:60", "noon", ""])(
    "rejects %j",
    (text) => {
      expect(parseTime(text)).toBeNull();
    },
  );
});

describe("wallClockToInstant", () => {
  it("reads Lagos opening hours as UTC+1", () => {
    expect(
      wallClockToInstant("2026-12-08", 540, "Africa/Lagos").toISOString(),
    ).toBe("2026-12-08T08:00:00.000Z");
  });

  it("treats 24:00 as the start of the next day", () => {
    expect(
      wallClockToInstant("2026-12-08", 1440, "Africa/Lagos").toISOString(),
    ).toBe("2026-12-08T23:00:00.000Z");
  });

  // A 09:00 opening must stay 09:00 local time on both sides of a clock change.
  it("keeps 09:00 local across London's spring change", () => {
    expect(
      wallClockToInstant("2027-03-27", 540, "Europe/London").toISOString(),
    ).toBe(
      "2027-03-27T09:00:00.000Z", // GMT
    );
    expect(
      wallClockToInstant("2027-03-29", 540, "Europe/London").toISOString(),
    ).toBe(
      "2027-03-29T08:00:00.000Z", // BST
    );
  });

  it("keeps 09:00 local across London's autumn change", () => {
    expect(
      wallClockToInstant("2026-10-24", 540, "Europe/London").toISOString(),
    ).toBe("2026-10-24T08:00:00.000Z");
    expect(
      wallClockToInstant("2026-10-26", 540, "Europe/London").toISOString(),
    ).toBe("2026-10-26T09:00:00.000Z");
  });

  it("moves a time skipped by the spring change forward", () => {
    // 01:30 doesn't exist in London on 28 March 2027; it becomes 02:30 BST.
    expect(
      wallClockToInstant("2027-03-28", 90, "Europe/London").toISOString(),
    ).toBe("2027-03-28T01:30:00.000Z");
  });

  it("takes the earlier of a time repeated by the autumn change", () => {
    // 01:30 happens twice in London on 25 October 2026; use the BST one.
    expect(
      wallClockToInstant("2026-10-25", 90, "Europe/London").toISOString(),
    ).toBe("2026-10-25T00:30:00.000Z");
  });

  it("rejects minutes outside a day", () => {
    expect(() =>
      wallClockToInstant("2026-12-08", 1441, "Africa/Lagos"),
    ).toThrow(RangeError);
    expect(() => wallClockToInstant("2026-12-08", -1, "Africa/Lagos")).toThrow(
      RangeError,
    );
  });
});

describe("instantToWallClock", () => {
  it("round-trips with wallClockToInstant", () => {
    const instant = wallClockToInstant("2026-12-31", 1410, "Africa/Lagos");
    expect(instantToWallClock(instant, "Africa/Lagos")).toEqual({
      date: "2026-12-31",
      minutes: 1410,
    });
  });

  it("gives the local date, not the UTC one", () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Lagos.
    expect(
      instantToWallClock(new Date("2026-12-31T23:30:00Z"), "Africa/Lagos"),
    ).toEqual({
      date: "2027-01-01",
      minutes: 30,
    });
    expect(todayIn("Africa/Lagos", new Date("2026-12-31T23:30:00Z"))).toBe(
      "2027-01-01",
    );
  });
});

describe("wholeDaysToPeriod", () => {
  it("covers whole local days, end exclusive", () => {
    const period = wholeDaysToPeriod(
      "2026-12-25",
      "2026-12-26",
      "Africa/Lagos",
    );
    expect(period.start.toISOString()).toBe("2026-12-24T23:00:00.000Z");
    expect(period.end.toISOString()).toBe("2026-12-26T23:00:00.000Z");
  });

  it("allows a single day", () => {
    const period = wholeDaysToPeriod(
      "2026-12-25",
      "2026-12-25",
      "Africa/Lagos",
    );
    expect(period.end.getTime() - period.start.getTime()).toBe(
      24 * 60 * 60 * 1000,
    );
  });

  it("handles a 23-hour day across a clock change", () => {
    const period = wholeDaysToPeriod(
      "2027-03-28",
      "2027-03-28",
      "Europe/London",
    );
    expect(period.end.getTime() - period.start.getTime()).toBe(
      23 * 60 * 60 * 1000,
    );
  });

  it("rejects an end before the start", () => {
    expect(() =>
      wholeDaysToPeriod("2026-12-26", "2026-12-25", "Africa/Lagos"),
    ).toThrow(RangeError);
  });
});

describe("helpers", () => {
  it("knows ISO weekdays", () => {
    expect(weekdayOf("2026-12-07")).toBe(1); // Monday
    expect(weekdayOf("2026-12-13")).toBe(7); // Sunday
  });

  it("validates IANA zones", () => {
    expect(isValidTimeZone("Africa/Lagos")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });
});

describe("periodToWholeDays", () => {
  it("reverses wholeDaysToPeriod, across a clock change", () => {
    const period = wholeDaysToPeriod(
      "2026-03-28",
      "2026-03-30",
      "Europe/London",
    );
    expect(periodToWholeDays(period, "Europe/London")).toEqual({
      from: "2026-03-28",
      to: "2026-03-30",
    });
  });

  it("handles a single day", () => {
    const period = wholeDaysToPeriod(
      "2027-01-12",
      "2027-01-12",
      "Africa/Lagos",
    );
    expect(periodToWholeDays(period, "Africa/Lagos")).toEqual({
      from: "2027-01-12",
      to: "2027-01-12",
    });
  });
});

describe("formatPlainDate", () => {
  it("names the weekday without shifting the date", () => {
    expect(formatPlainDate("2027-01-12")).toBe("Tue 12 Jan");
  });
});

describe("addDays", () => {
  it("crosses months and years", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});

describe("formatInstant", () => {
  const instant = new Date("2027-01-12T09:30:00Z");
  it("shows wall-clock time in the zone", () => {
    expect(formatInstant(instant, "Africa/Lagos")).toBe("10:30");
    expect(formatInstant(instant, "Africa/Lagos", "day-time")).toBe(
      "Tue 12 Jan, 10:30",
    );
    expect(formatInstant(instant, "Africa/Lagos", "long")).toBe(
      "Tuesday 12 January 2027",
    );
  });
});
