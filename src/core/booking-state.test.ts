import { describe, expect, it } from "vitest";
import {
  BOOKING_STATUSES,
  isFinal,
  transition,
  type BookingAction,
  type BookingStatus,
} from "./booking-state";

const ACTIONS: BookingAction[] = [
  "confirm",
  "expire",
  "confirm_late",
  "complete",
  "mark_no_show",
  "cancel",
];

// Every allowed move, from the diagram in docs/plan.md §7.2.
const ALLOWED: [BookingStatus, BookingAction, BookingStatus][] = [
  ["held", "confirm", "confirmed"],
  ["held", "expire", "expired"],
  ["held", "cancel", "cancelled"],
  ["confirmed", "complete", "completed"],
  ["confirmed", "mark_no_show", "no_show"],
  ["confirmed", "cancel", "cancelled"],
  ["expired", "confirm_late", "confirmed"],
];

describe("transition", () => {
  it.each(ALLOWED)("%s --%s--> %s", (from, action, to) => {
    expect(transition(from, action)).toEqual({ ok: true, from, to });
  });

  it("refuses every move not in the diagram, saying why", () => {
    for (const from of BOOKING_STATUSES) {
      for (const action of ACTIONS) {
        if (ALLOWED.some(([f, a]) => f === from && a === action)) continue;
        const result = transition(from, action);
        expect(result.ok, `${from} --${action}-->`).toBe(false);
        if (!result.ok) expect(result.reason).toMatch(/\.$/);
      }
    }
  });

  it("can't confirm a hold that already expired (a late payment)", () => {
    expect(transition("expired", "confirm")).toEqual({
      ok: false,
      from: "expired",
      reason: "This booking's hold ran out before it was paid.",
    });
  });

  it("can't confirm twice (a duplicate webhook)", () => {
    expect(transition("confirmed", "confirm").ok).toBe(false);
    expect(transition("confirmed", "confirm_late").ok).toBe(false);
  });

  it("only revives an expired hold, never a cancelled booking", () => {
    expect(transition("held", "confirm_late").ok).toBe(false);
    expect(transition("cancelled", "confirm_late").ok).toBe(false);
  });
});

describe("isFinal", () => {
  it("is true only for statuses nothing can follow", () => {
    expect(BOOKING_STATUSES.filter(isFinal)).toEqual([
      "completed",
      "no_show",
      "cancelled",
    ]);
  });
});
