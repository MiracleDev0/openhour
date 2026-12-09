// A booking's history in plain words, for the dashboard's side panel.
import { formatNaira } from "./money";

export type HistoryEntry = {
  type: string;
  toStatus: string | null;
  actorType: string;
  /** The signed-in person who did it, if anyone. */
  actorName: string | null;
  data: unknown;
};

const field = (data: unknown, key: string): unknown =>
  data && typeof data === "object"
    ? (data as Record<string, unknown>)[key]
    : undefined;

function who(e: HistoryEntry): string {
  if (e.actorName) return e.actorName;
  switch (e.actorType) {
    case "customer":
      return "the customer";
    case "owner":
      return "the owner";
    case "manager":
      return "a manager";
    case "staff":
      return "staff";
    default:
      return "OpenHour";
  }
}

const EMAILS: Record<string, string> = {
  confirmation_email: "Confirmation email",
  reschedule_email: "New-time email",
  reassign_email: "New-person email",
  reminder_email: "Reminder email",
  cancellation_email: "Cancellation email",
  team_email: "Team email",
};

/** "Cancelled by Grace Bello: Stylist is ill", "Deposit paid", … */
export function describeEvent(e: HistoryEntry): string {
  if (e.type in EMAILS)
    return field(e.data, "sent") === false
      ? `${EMAILS[e.type]} not sent (email isn't set up)`
      : `${EMAILS[e.type]} sent`;

  switch (e.type) {
    case "created":
      if (field(e.data, "via") === "dashboard")
        return `${field(e.data, "channel") === "phone" ? "Phone booking" : "Walk-in"}, added by ${who(e)}`;
      return e.toStatus === "held"
        ? "Booked online; time held while they pay the deposit"
        : "Booked online";
    case "paid":
      return "Deposit paid";
    case "paid_late":
      return "Deposit paid after the hold ran out; the time was still free";
    case "expired":
      return "Hold ran out before the deposit was paid";
    case "cancelled": {
      const reason = field(e.data, "reason");
      return `Cancelled by ${who(e)}${typeof reason === "string" && reason ? `: ${reason}` : ""}`;
    }
    case "refund_due": {
      const amount = field(e.data, "amountKobo");
      return typeof amount === "number"
        ? `Refund of ${formatNaira(amount)} started`
        : "Refund started";
    }
    case "refunded":
      return "Deposit refunded through Paystack";
    case "rescheduled":
      return `Moved to a new time by ${who(e)}`;
    case "reassigned": {
      const from = field(e.data, "from");
      const to = field(e.data, "to");
      return typeof from === "string" && typeof to === "string"
        ? `Moved from ${from} to ${to} by ${who(e)}`
        : `Moved to someone else by ${who(e)}`;
    }
    case "completed":
      return `Marked completed by ${who(e)}`;
    case "no_show":
      return `Marked as a no-show by ${who(e)}`;
    default: {
      const text = e.type.replaceAll("_", " ");
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
  }
}
