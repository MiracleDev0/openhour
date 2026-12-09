import { describe, expect, it } from "vitest";
import { DEMO_EMAIL_CAPS, demoEmailDecision } from "./demo-caps";

describe("demoEmailDecision", () => {
  it("uses 5 per email, 7 per visitor and 100 a day", () => {
    expect(DEMO_EMAIL_CAPS).toEqual({ perEmail: 5, perIp: 7, total: 100 });
  });

  it("sends while everything is under its cap", () => {
    expect(demoEmailDecision({ email: 4, ip: 6, total: 99 })).toEqual({
      send: true,
    });
  });

  it("stops at the fifth email to one address", () => {
    expect(demoEmailDecision({ email: 5, ip: 0, total: 5 })).toEqual({
      send: false,
      reason: "email",
    });
  });

  it("stops at the seventh email from one visitor", () => {
    expect(demoEmailDecision({ email: 1, ip: 7, total: 7 })).toEqual({
      send: false,
      reason: "ip",
    });
  });

  it("stops everyone once the day's total is reached", () => {
    expect(demoEmailDecision({ email: 0, ip: 0, total: 100 })).toEqual({
      send: false,
      reason: "total",
    });
  });

  it("takes other caps", () => {
    const caps = { perEmail: 1, perIp: 1, total: 10 };
    expect(demoEmailDecision({ email: 0, ip: 0, total: 0 }, caps).send).toBe(
      true,
    );
    expect(demoEmailDecision({ email: 1, ip: 0, total: 1 }, caps).send).toBe(
      false,
    );
  });
});
