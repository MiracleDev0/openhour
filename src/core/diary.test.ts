import { describe, expect, it } from "vitest";
import { diaryRange, hourMarks, minutesOnDay } from "./diary";

const LAGOS = "Africa/Lagos"; // UTC+1, no clock changes

describe("diaryRange", () => {
  it("covers the opening hours in whole hours", () => {
    expect(diaryRange([{ start: 9 * 60 + 30, end: 17 * 60 + 15 }], [])).toEqual(
      { start: 9 * 60, end: 18 * 60 },
    );
  });

  it("stretches to fit a booking outside opening hours", () => {
    expect(
      diaryRange(
        [{ start: 9 * 60, end: 17 * 60 }],
        [{ start: 7 * 60 + 30, end: 8 * 60 + 30 }],
      ),
    ).toEqual({ start: 7 * 60, end: 17 * 60 });
  });

  it("shows a working day when nothing is open or booked", () => {
    expect(diaryRange([], [])).toEqual({ start: 9 * 60, end: 17 * 60 });
  });

  it("never runs past midnight", () => {
    expect(diaryRange([{ start: 20 * 60, end: 1440 }], [])).toEqual({
      start: 20 * 60,
      end: 1440,
    });
  });
});

describe("minutesOnDay", () => {
  it("gives wall-clock minutes in the business's zone", () => {
    expect(
      minutesOnDay(
        new Date("2027-01-12T09:00:00Z"),
        new Date("2027-01-12T10:30:00Z"),
        "2027-01-12",
        LAGOS,
      ),
    ).toEqual({ start: 10 * 60, end: 11 * 60 + 30 });
  });

  it("cuts a booking off at midnight", () => {
    expect(
      minutesOnDay(
        new Date("2027-01-12T22:00:00Z"),
        new Date("2027-01-13T01:00:00Z"),
        "2027-01-12",
        LAGOS,
      ),
    ).toEqual({ start: 23 * 60, end: 1440 });
    expect(
      minutesOnDay(
        new Date("2027-01-12T22:00:00Z"),
        new Date("2027-01-13T01:00:00Z"),
        "2027-01-13",
        LAGOS,
      ),
    ).toEqual({ start: 0, end: 2 * 60 });
  });
});

describe("hourMarks", () => {
  it("draws a line on every hour, both ends included", () => {
    expect(hourMarks({ start: 9 * 60, end: 12 * 60 })).toEqual([
      540, 600, 660, 720,
    ]);
  });
});
