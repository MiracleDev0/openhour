import { describe, expect, it } from "vitest";
import {
  checkSuspensionDates,
  FAR_FUTURE,
  hasEnded,
  isSuspendedAt,
  suspensionOf,
  suspensionPeriod,
} from "./suspension";

const at = (iso: string) => new Date(iso);
const s = {
  from: at("2027-01-10T00:00:00Z"),
  until: at("2027-01-20T00:00:00Z"),
};

describe("suspension", () => {
  it("reads a staff row", () => {
    expect(suspensionOf({ suspendedFrom: null, suspendedUntil: null })).toBe(
      null,
    );
    expect(
      suspensionOf({ suspendedFrom: s.from, suspendedUntil: null }),
    ).toEqual({ from: s.from, until: null });
  });

  it("applies from its start, up to but not at its end", () => {
    expect(isSuspendedAt(s, at("2027-01-09T23:59:00Z"))).toBe(false);
    expect(isSuspendedAt(s, s.from)).toBe(true);
    expect(isSuspendedAt(s, at("2027-01-19T23:59:00Z"))).toBe(true);
    expect(isSuspendedAt(s, s.until)).toBe(false);
    expect(isSuspendedAt(null, s.from)).toBe(false);
  });

  it("with no end, lasts until lifted", () => {
    const open = { from: s.from, until: null };
    expect(isSuspendedAt(open, at("2040-01-01T00:00:00Z"))).toBe(true);
    expect(hasEnded(open, at("2040-01-01T00:00:00Z"))).toBe(false);
    expect(suspensionPeriod(open)).toEqual({ start: s.from, end: FAR_FUTURE });
  });

  it("knows when it's over", () => {
    expect(hasEnded(s, at("2027-01-15T00:00:00Z"))).toBe(false);
    expect(hasEnded(s, s.until)).toBe(true);
  });
});

describe("checkSuspensionDates", () => {
  const today = "2027-01-10";
  it("accepts today onwards, with or without a last day", () => {
    expect(checkSuspensionDates({ from: today, until: "" }, today)).toEqual({
      ok: true,
      from: today,
      until: null,
    });
    expect(
      checkSuspensionDates({ from: today, until: "2027-01-12" }, today),
    ).toEqual({ ok: true, from: today, until: "2027-01-12" });
    expect(checkSuspensionDates({ from: today, until: today }, today).ok).toBe(
      true,
    );
  });

  it("refuses the past, a missing start, and an end before the start", () => {
    expect(checkSuspensionDates({ from: "", until: "" }, today)).toEqual({
      ok: false,
      errors: { from: "Pick a date" },
    });
    expect(
      checkSuspensionDates({ from: "2027-01-09", until: "" }, today),
    ).toEqual({ ok: false, errors: { from: "Pick today or a later day" } });
    expect(
      checkSuspensionDates({ from: "2027-01-12", until: "2027-01-11" }, today),
    ).toEqual({
      ok: false,
      errors: { until: "Pick a day on or after the first" },
    });
  });
});
