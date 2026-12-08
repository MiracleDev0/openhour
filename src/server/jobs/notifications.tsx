import "server-only";
// Emails, sent from Inngest so each one retries on its own if Gmail fails
// (docs/plan.md "Notifications"). Every send re-reads the booking first, so
// an email never goes out about a booking that has since changed.
import { and, desc, eq, gt } from "drizzle-orm";
import { calendarFile } from "@/core/ics";
import { formatInstant } from "@/core/time";
import { bookingLinkToken, bookingUrl } from "../booking-links";
import type { Database } from "../db";
import {
  booking,
  bookingEvent,
  business,
  customer,
  invitation,
  organization,
  payment,
  service,
  staff,
  staffInvitation,
  user,
} from "../db/schema";
import type { Mailer } from "../email/mailer";
import {
  BookingCancelledEmail,
  BookingConfirmedEmail,
  BookingReminderEmail,
  renderEmail,
  StaffInviteEmail,
  type BookingEmailData,
} from "../email/templates";
import { absoluteUrl } from "../site-url";
import {
  inngest,
  type BookingCancelled,
  type BookingConfirmed,
  type BookingRescheduled,
  type StaffInvited,
} from "./client";

/** The reminder goes this long before the appointment. */
export const REMINDER_BEFORE_MS = 24 * 60 * 60 * 1000;

type Deps = { db: Database; mailer: Mailer };

async function loadBooking(db: Database, bookingId: string) {
  const [row] = await db
    .select({
      id: booking.id,
      businessId: booking.businessId,
      status: booking.status,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      priceKobo: booking.priceKobo,
      depositKobo: booking.depositKobo,
      idempotencyKey: booking.idempotencyKey,
      serviceName: service.name,
      staffName: staff.displayName,
      customerName: customer.name,
      customerEmail: customer.email,
      businessName: organization.name,
      businessSlug: organization.slug,
      businessPhone: business.phone,
      businessAddress: business.address,
      timezone: business.timezone,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(staff, eq(staff.id, booking.staffId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .innerJoin(organization, eq(organization.id, booking.businessId))
    .innerJoin(business, eq(business.id, booking.businessId))
    .where(eq(booking.id, bookingId));
  if (!row) return null;
  const [paid] = await db
    .select({ id: payment.id })
    .from(payment)
    .where(and(eq(payment.bookingId, bookingId), eq(payment.status, "success")))
    .limit(1);
  const token = bookingLinkToken(row.businessId, row.idempotencyKey);
  const data: BookingEmailData = {
    ...row,
    depositPaid: !!paid,
    link: bookingUrl(row.businessSlug, token),
  };
  return { row, data };
}

type Kind = "confirmation" | "reschedule" | "reminder" | "cancellation";

/**
 * Sends one booking email if the booking is still in the state the email is
 * about. Returns when the appointment starts, or null if nothing was sent.
 */
export async function sendBookingEmail(
  { db, mailer }: Deps,
  bookingId: string,
  kind: Kind,
  opts: { expectedStart?: string; refundKobo?: number; keptKobo?: number } = {},
): Promise<{ startsAt: string; sent: boolean } | null> {
  const loaded = await loadBooking(db, bookingId);
  if (!loaded) return null;
  const { row, data } = loaded;
  // Booked at the desk without an email: there's no one to write to.
  if (!row.customerEmail) return null;

  const wanted = kind === "cancellation" ? "cancelled" : "confirmed";
  if (row.status !== wanted) return null;
  // Moved since this was scheduled: the new time has its own reminder.
  if (
    opts.expectedStart &&
    row.startsAt.getTime() !== new Date(opts.expectedStart).getTime()
  )
    return null;

  const where = [data.businessName, data.businessAddress]
    .filter(Boolean)
    .join(", ");
  const ics = calendarFile({
    uid: `${row.id}@openhour`,
    start: row.startsAt,
    end: row.endsAt,
    summary: `${data.serviceName} at ${data.businessName}`,
    location: where,
    description: `With ${data.staffName}. Your booking: ${data.link}`,
    url: data.link,
    method: kind === "cancellation" ? "CANCEL" : "PUBLISH",
    // Calendars apply an update only if its number is higher than the last.
    sequence:
      kind === "confirmation" || kind === "reminder"
        ? 0
        : Math.floor(Date.now() / 1000),
  });

  const content = await renderEmail(
    kind === "confirmation" ? (
      <BookingConfirmedEmail b={data} />
    ) : kind === "reschedule" ? (
      <BookingConfirmedEmail b={data} moved />
    ) : kind === "reminder" ? (
      <BookingReminderEmail b={data} />
    ) : (
      <BookingCancelledEmail
        b={data}
        refundKobo={opts.refundKobo}
        keptKobo={opts.keptKobo}
      />
    ),
  );
  // The day and time make each booking's subject its own, so Gmail doesn't
  // thread different bookings together and fold their buttons away as
  // "quoted text".
  const prefix = {
    confirmation: "Booked",
    reschedule: "Moved",
    reminder: "Reminder",
    cancellation: "Cancelled",
  }[kind];
  const subject = `${prefix}: ${data.serviceName} at ${data.businessName}, ${formatInstant(data.startsAt, data.timezone, "day-time")}`;

  const { sent } = await mailer.send({
    to: row.customerEmail,
    subject,
    fromName: data.businessName,
    ...content,
    attachments:
      kind === "reminder"
        ? undefined
        : [
            {
              filename: "booking.ics",
              content: ics,
              contentType: `text/calendar; charset=utf-8; method=${kind === "cancellation" ? "CANCEL" : "PUBLISH"}`,
            },
          ],
  });

  await db.insert(bookingEvent).values({
    bookingId,
    type: `${kind}_email`,
    actorType: "system",
    data: { sent },
  });
  return { startsAt: row.startsAt.toISOString(), sent };
}

/** Emails the newest working invite link for a staff member. */
export async function sendInviteEmail(
  { db, mailer }: Deps,
  staffId: string,
): Promise<boolean> {
  const [invite] = await db
    .select({
      token: invitation.id,
      email: invitation.email,
      expiresAt: invitation.expiresAt,
      businessName: organization.name,
      timezone: business.timezone,
      inviterName: user.name,
      staffName: staff.displayName,
    })
    .from(staffInvitation)
    .innerJoin(invitation, eq(invitation.id, staffInvitation.invitationId))
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(business, eq(business.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .innerJoin(staff, eq(staff.id, staffInvitation.staffId))
    .where(
      and(
        eq(staffInvitation.staffId, staffId),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(invitation.createdAt))
    .limit(1);
  if (!invite) return false;

  const content = await renderEmail(
    <StaffInviteEmail
      i={{ ...invite, link: absoluteUrl(`/invite/${invite.token}`) }}
    />,
  );
  const { sent } = await mailer.send({
    to: invite.email,
    subject: `${invite.inviterName} invited you to ${invite.businessName} on OpenHour`,
    fromName: `${invite.businessName} on OpenHour`,
    ...content,
  });
  return sent;
}

export function notificationFunctions(deps: Deps) {
  /**
   * Confirmation now, reminder 24 hours before. Cancelling the booking stops
   * the run, so no reminder goes out for it.
   */
  type Step = Parameters<
    Parameters<typeof inngest.createFunction>[1]
  >[0]["step"];

  /** Send the first email, then the reminder 24 hours before, if still due. */
  async function emailThenRemind(
    step: Step,
    bookingId: string,
    first: "confirmation" | "reschedule",
    expectedStart?: string,
  ) {
    const sentFirst = await step.run(`send-${first}`, () =>
      sendBookingEmail(deps, bookingId, first, { expectedStart }),
    );
    if (!sentFirst) return { [first]: "no longer needed" };
    const outcome = sentFirst.sent ? "sent" : "skipped";

    // Decided inside a step so the answer is the same when the run replays.
    const remindAt = await step.run("plan-reminder", () => {
      const at = new Date(sentFirst.startsAt).getTime() - REMINDER_BEFORE_MS;
      return at > Date.now() ? new Date(at).toISOString() : null;
    });
    if (!remindAt) return { [first]: outcome, reminder: "too soon" };

    await step.sleepUntil("wait-for-reminder", new Date(remindAt));
    const reminded = await step.run("send-reminder", () =>
      sendBookingEmail(deps, bookingId, "reminder", {
        expectedStart: sentFirst.startsAt,
      }),
    );
    return {
      [first]: outcome,
      reminder: reminded ? "sent" : "no longer needed",
    };
  }

  /**
   * Confirmation now, reminder 24 hours before. Cancelling the booking stops
   * the run; moving it leaves this run's reminder with nothing to do, since
   * every send checks the time is still the one it was planned for.
   */
  const bookingEmails = inngest.createFunction(
    {
      id: "booking-emails",
      triggers: [{ event: "booking/confirmed" }],
      // One run per booking, however many times it's reported confirmed.
      idempotency: "event.data.bookingId",
      cancelOn: [{ event: "booking/cancelled", match: "data.bookingId" }],
    },
    async ({ event, step }) => {
      const { bookingId } = event.data as BookingConfirmed["data"];
      const result = await emailThenRemind(step, bookingId, "confirmation");
      return result.confirmation === "no longer needed"
        ? { confirmation: "not confirmed" }
        : result;
    },
  );

  /** After a move: "Moved" with the new calendar entry, then a new reminder. */
  const rescheduledEmails = inngest.createFunction(
    {
      id: "booking-rescheduled-emails",
      triggers: [{ event: "booking/rescheduled" }],
      cancelOn: [
        { event: "booking/cancelled", match: "data.bookingId" },
        // Moved again: the newer run takes over.
        {
          event: "booking/rescheduled",
          if: "event.data.bookingId == async.data.bookingId && event.data.startsAt != async.data.startsAt",
        },
      ],
    },
    async ({ event, step }) => {
      const { bookingId, startsAt } = event.data as BookingRescheduled["data"];
      return emailThenRemind(step, bookingId, "reschedule", startsAt);
    },
  );

  const cancellationEmail = inngest.createFunction(
    {
      id: "booking-cancelled-email",
      triggers: [{ event: "booking/cancelled" }],
      idempotency: "event.data.bookingId",
    },
    async ({ event, step }) => {
      const { bookingId, refundKobo, keptKobo } =
        event.data as BookingCancelled["data"];
      return step.run("send-cancellation", () =>
        sendBookingEmail(deps, bookingId, "cancellation", {
          refundKobo,
          keptKobo,
        }),
      );
    },
  );

  const inviteEmail = inngest.createFunction(
    { id: "staff-invite-email", triggers: [{ event: "team/invited" }] },
    async ({ event, step }) => {
      const { staffId } = event.data as StaffInvited["data"];
      return step.run("send-invite", () => sendInviteEmail(deps, staffId));
    },
  );

  return [bookingEmails, rescheduledEmails, cancellationEmail, inviteEmail];
}
