import { describe, expect, it } from "vitest";
import { changeTerms } from "./cancellation";

const start = new Date("2027-03-10T10:00:00Z");
const hoursBefore = (h: number) => new Date(start.getTime() - h * 3_600_000);

describe("changeTerms", () => {
  it("is free, refunded and movable before the window", () => {
    expect(
      changeTerms({
        startsAt: start,
        now: hoursBefore(25),
        windowHours: 24,
        paidKobo: 1_000_000,
      }),
    ).toEqual({
      freeUntil: hoursBefore(24),
      started: false,
      free: true,
      canCancel: true,
      canReschedule: true,
      refundKobo: 1_000_000,
      keptKobo: 0,
    });
  });

  it("keeps the deposit and stops moves inside the window", () => {
    const t = changeTerms({
      startsAt: start,
      now: hoursBefore(23),
      windowHours: 24,
      paidKobo: 1_000_000,
    });
    expect(t).toMatchObject({
      free: false,
      canCancel: true,
      canReschedule: false,
      refundKobo: 0,
      keptKobo: 1_000_000,
    });
  });

  it("is no longer free exactly at the deadline", () => {
    expect(
      changeTerms({
        startsAt: start,
        now: hoursBefore(24),
        windowHours: 24,
        paidKobo: 0,
      }).free,
    ).toBe(false);
  });

  it("with no window, is free until it starts", () => {
    expect(
      changeTerms({
        startsAt: start,
        now: hoursBefore(0.1),
        windowHours: 0,
        paidKobo: 500_000,
      }),
    ).toMatchObject({ free: true, refundKobo: 500_000 });
  });

  it("allows nothing once it has started", () => {
    expect(
      changeTerms({
        startsAt: start,
        now: start,
        windowHours: 24,
        paidKobo: 500_000,
      }),
    ).toMatchObject({
      started: true,
      canCancel: false,
      canReschedule: false,
      refundKobo: 0,
      keptKobo: 0,
    });
  });

  it("has nothing to refund or keep without a paid deposit", () => {
    expect(
      changeTerms({
        startsAt: start,
        now: hoursBefore(2),
        windowHours: 24,
        paidKobo: 0,
      }),
    ).toMatchObject({ canCancel: true, refundKobo: 0, keptKobo: 0 });
  });
});
