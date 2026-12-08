import { describe, expect, it } from "vitest";
import { describeEvent, type HistoryEntry } from "./booking-history";

const entry = (e: Partial<HistoryEntry>): HistoryEntry => ({
  type: "created",
  toStatus: null,
  actorType: "system",
  actorName: null,
  data: null,
  ...e,
});

describe("describeEvent", () => {
  it("says how the booking was made", () => {
    expect(describeEvent(entry({ toStatus: "confirmed" }))).toBe(
      "Booked online",
    );
    expect(describeEvent(entry({ toStatus: "held" }))).toBe(
      "Booked online; time held while they pay the deposit",
    );
  });

  it("says who added a walk-in or phone booking", () => {
    const desk = (channel: string) =>
      entry({
        toStatus: "confirmed",
        actorType: "staff",
        actorName: "Ada Okafor",
        data: { via: "dashboard", channel },
      });
    expect(describeEvent(desk("walk-in"))).toBe("Walk-in, added by Ada Okafor");
    expect(describeEvent(desk("phone"))).toBe(
      "Phone booking, added by Ada Okafor",
    );
  });

  it("names who cancelled and why", () => {
    expect(
      describeEvent(
        entry({
          type: "cancelled",
          actorType: "owner",
          actorName: "Grace Bello",
          data: { reason: "Stylist is ill" },
        }),
      ),
    ).toBe("Cancelled by Grace Bello: Stylist is ill");
    expect(
      describeEvent(entry({ type: "cancelled", actorType: "customer" })),
    ).toBe("Cancelled by the customer");
  });

  it("shows refunds in naira", () => {
    expect(
      describeEvent(
        entry({ type: "refund_due", data: { amountKobo: 1_000_000 } }),
      ),
    ).toBe("Refund of ₦10,000 started");
    expect(describeEvent(entry({ type: "refunded" }))).toBe(
      "Deposit refunded through Paystack",
    );
  });

  it("says when an email wasn't sent", () => {
    expect(
      describeEvent(
        entry({ type: "confirmation_email", data: { sent: true } }),
      ),
    ).toBe("Confirmation email sent");
    expect(
      describeEvent(entry({ type: "reminder_email", data: { sent: false } })),
    ).toBe("Reminder email not sent (email isn't set up)");
  });

  it("names who marked the outcome", () => {
    expect(
      describeEvent(
        entry({ type: "no_show", actorType: "staff", actorName: "Ada Okafor" }),
      ),
    ).toBe("Marked as a no-show by Ada Okafor");
  });

  it("says who moved it", () => {
    expect(
      describeEvent(entry({ type: "rescheduled", actorType: "customer" })),
    ).toBe("Moved to a new time by the customer");
    expect(
      describeEvent(entry({ type: "reschedule_email", data: { sent: true } })),
    ).toBe("New-time email sent");
  });

  it("says who a booking was handed between", () => {
    expect(
      describeEvent(
        entry({
          type: "reassigned",
          actorType: "owner",
          data: { from: "Tunde Bakare", to: "Ada Okafor" },
        }),
      ),
    ).toBe("Moved from Tunde Bakare to Ada Okafor by the owner");
    expect(
      describeEvent(entry({ type: "reassign_email", data: { sent: true } })),
    ).toBe("New-person email sent");
  });

  it("falls back to readable words for anything new", () => {
    expect(describeEvent(entry({ type: "moved_by_owner" }))).toBe(
      "Moved by owner",
    );
  });
});
