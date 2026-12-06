import { describe, expect, it } from "vitest";
import { inviteProblem, sameEmail } from "./invite-status";

const now = new Date("2027-01-10T12:00:00Z");
const later = new Date("2027-01-11T12:00:00Z");

describe("inviteProblem", () => {
  it("accepts a pending, unexpired invite for an unclaimed profile", () => {
    expect(
      inviteProblem(
        { status: "pending", expiresAt: later, staffUserId: null },
        now,
      ),
    ).toBeNull();
  });

  it.each([
    [{ status: "accepted", expiresAt: later, staffUserId: null }, "used"],
    [{ status: "canceled", expiresAt: later, staffUserId: null }, "cancelled"],
    [{ status: "pending", expiresAt: now, staffUserId: null }, "expired"],
    [{ status: "pending", expiresAt: later, staffUserId: "u1" }, "taken"],
  ] as const)("explains %o as %s", (invite, problem) => {
    expect(inviteProblem(invite, now)).toBe(problem);
  });
});

describe("sameEmail", () => {
  it("ignores case and surrounding spaces", () => {
    expect(sameEmail(" Kemi@Example.com", "kemi@example.com")).toBe(true);
    expect(sameEmail("kemi@example.com", "kemi@example.org")).toBe(false);
  });
});
