import { describe, expect, it } from "vitest";
import {
  defaultWeeklyHours,
  fromRules,
  isOpenAnyDay,
  mergeRanges,
  groupHours,
  summarizeHours,
  toRules,
  unionHours,
  validateWeeklyHours,
  type WeeklyHours,
} from "./hours";

const closed = (): WeeklyHours => ({
  1: [],
  2: [],
  3: [],
  4: [],
  5: [],
  6: [],
  7: [],
});

describe("defaultWeeklyHours", () => {
  it("is Monday to Saturday, 09:00–18:00", () => {
    expect(summarizeHours(defaultWeeklyHours())).toBe(
      "Mon–Sat 09:00–18:00 · Sun closed",
    );
  });

  it("returns a fresh copy each time", () => {
    const a = defaultWeeklyHours();
    a[1][0].start = 0;
    expect(defaultWeeklyHours()[1][0].start).toBe(540);
  });
});

describe("validateWeeklyHours", () => {
  it("accepts the defaults and a split day", () => {
    const hours = defaultWeeklyHours();
    hours[3] = [
      { start: 540, end: 780 },
      { start: 840, end: 1080 },
    ];
    expect(validateWeeklyHours(hours)).toEqual([]);
  });

  it("explains closing before opening", () => {
    const hours = closed();
    hours[2] = [{ start: 1080, end: 540 }];
    expect(validateWeeklyHours(hours)).toEqual([
      {
        weekday: 2,
        message:
          "Tuesday: closing time (09:00) must be after opening time (18:00).",
      },
    ]);
  });

  it("explains overlapping ranges, whatever order they were entered in", () => {
    const hours = closed();
    hours[5] = [
      { start: 720, end: 1080 },
      { start: 540, end: 780 },
    ];
    expect(validateWeeklyHours(hours)).toEqual([
      { weekday: 5, message: "Friday: 09:00–13:00 and 12:00–18:00 overlap." },
    ]);
  });

  it("allows ranges that touch", () => {
    const hours = closed();
    hours[1] = [
      { start: 540, end: 720 },
      { start: 720, end: 1080 },
    ];
    expect(validateWeeklyHours(hours)).toEqual([]);
  });

  it("rejects times outside a day", () => {
    const hours = closed();
    hours[7] = [{ start: -30, end: 600 }];
    expect(validateWeeklyHours(hours)[0].message).toBe(
      "Sunday: use times between 00:00 and 24:00.",
    );
  });
});

describe("rules", () => {
  it("round-trips through availability_rule rows", () => {
    const hours = defaultWeeklyHours();
    hours[6] = [
      { start: 840, end: 1020 },
      { start: 600, end: 780 },
    ];
    const back = fromRules(toRules(hours));
    expect(back[6]).toEqual([
      { start: 600, end: 780 },
      { start: 840, end: 1020 },
    ]);
    expect(back[1]).toEqual(hours[1]);
    expect(toRules(hours)).toHaveLength(7);
  });
});

describe("summarizeHours", () => {
  it("groups consecutive days with the same hours", () => {
    const hours = defaultWeeklyHours();
    hours[6] = [{ start: 600, end: 960 }];
    expect(summarizeHours(hours)).toBe(
      "Mon–Fri 09:00–18:00 · Sat 10:00–16:00 · Sun closed",
    );
  });

  it("doesn't group days that aren't next to each other", () => {
    const hours = closed();
    hours[1] = [{ start: 540, end: 1080 }];
    hours[3] = [{ start: 540, end: 1080 }];
    expect(summarizeHours(hours)).toBe(
      "Mon 09:00–18:00 · Tue closed · Wed 09:00–18:00 · Thu–Sun closed",
    );
  });

  it("gives the groups for a two-column list, closed days with no times", () => {
    const hours = defaultWeeklyHours();
    hours[6] = [
      { start: 600, end: 720 },
      { start: 780, end: 960 },
    ];
    expect(groupHours(hours)).toEqual([
      { days: "Mon–Fri", times: "09:00–18:00" },
      { days: "Sat", times: "10:00–12:00, 13:00–16:00" },
      { days: "Sun", times: null },
    ]);
  });

  it("says when a business is never open", () => {
    expect(summarizeHours(closed())).toBe("Closed every day");
    expect(isOpenAnyDay(closed())).toBe(false);
  });
});

describe("unionHours", () => {
  it("combines staff hours into when the business is open", () => {
    const early = closed();
    early[1] = [{ start: 480, end: 840 }];
    const late = closed();
    late[1] = [{ start: 720, end: 1200 }];
    late[2] = [{ start: 600, end: 660 }];
    const split = closed();
    split[2] = [{ start: 660, end: 720 }];

    const all = unionHours([early, late, split]);
    expect(all[1]).toEqual([{ start: 480, end: 1200 }]);
    expect(all[2]).toEqual([{ start: 600, end: 720 }]);
    expect(all[3]).toEqual([]);
  });

  it("keeps gaps between ranges", () => {
    expect(
      mergeRanges([
        { start: 840, end: 1080 },
        { start: 540, end: 780 },
      ]),
    ).toEqual([
      { start: 540, end: 780 },
      { start: 840, end: 1080 },
    ]);
  });
});
