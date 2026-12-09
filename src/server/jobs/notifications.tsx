import "server-only";
// Emails, sent from Inngest so each one retries on its own if Gmail fails
// (docs/plan.md "Notifications"). Every send re-reads the booking first, so
// an email never goes out about a booking that has since changed.
import { and, desc, eq, gt } from "drizzle-orm";
import { calendarFile } from "@/core/ics";
import { nearestSlots } from "@/core/availability";
import { describeEvent } from "@/core/booking-history";
import { teamRecipients } from "@/core/team-recipients";
import { formatInstant, instantToWallClock, todayIn } from "@/core/time";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
} from "@/features/booking/queries";
import { bookingLinkToken, bookingUrl } from "../booking-links";
import type { Database } from "../db";
import {
  booking,
  bookingEvent,
  business,
  customer,
  invitation,
  member,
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
  TeamBookingEmail,
  type BookingEmailData,
  type TeamEmailKind,
  type RebookOption,
} from "../email/templates";
import { absoluteUrl } from "../site-url";
import {
  inngest,
  type BookingCancelled,
  type BookingConfirmed,
  type BookingForTeam,
  type BookingReassigned,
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
      serviceId: booking.serviceId,
      staffId: booking.staffId,
      status: booking.status,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      priceKobo: booking.priceKobo,
      depositKobo: booking.depositKobo,
      idempotencyKey: booking.idempotencyKey,
      serviceName: service.name,
      staffName: staff.displayName,
      customerName: booking.customerName,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      businessName: organization.name,
      businessSlug: organization.slug,
      businessPhone: business.phone,
      businessAddress: business.address,
      timezone: business.timezone,
      isDemo: business.isDemo,
      emailCustomer: booking.emailCustomer,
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
    demo: row.isDemo,
  };
  return { row, data };
}

/**
 * If the business called the booking off (not the customer), its reason and
 * the nearest free times for the same service, so they can book again in one
 * tap. Null when the customer cancelled it themselves.
 */
async function businessCancellation(
  db: Database,
  row: {
    id: string;
    serviceId: string;
    staffId: string;
    startsAt: Date;
    businessSlug: string;
  },
) {
  const [cancelled] = await db
    .select({ actorType: bookingEvent.actorType, data: bookingEvent.data })
    .from(bookingEvent)
    .where(
      and(
        eq(bookingEvent.bookingId, row.id),
        eq(bookingEvent.type, "cancelled"),
      ),
    )
    .orderBy(desc(bookingEvent.at))
    .limit(1);
  const byBusiness = ["owner", "manager", "staff"];
  if (!cancelled || !byBusiness.includes(cancelled.actorType)) return null;
  const reason =
    (cancelled.data as { reason?: string } | null)?.reason?.trim() || null;

  const book = `/${row.businessSlug}/book/${row.serviceId}`;
  const allTimes = absoluteUrl(book);
  const biz = await getBookingBusiness(row.businessSlug);
  const svc = biz ? await getBookableService(biz.id, row.serviceId) : null;
  if (!biz || !svc || !svc.team.length)
    return { reason, options: [], allTimes };

  const days = await getAvailability({
    biz,
    svc,
    staffId: null,
    from: todayIn(biz.timezone),
    days: 14,
  });
  const name = new Map(svc.team.map((s) => [s.id, s.displayName]));
  const options: RebookOption[] = nearestSlots(days, row.startsAt, 3).map(
    (slot) => {
      // The same person if they're free then; otherwise whoever is.
      const who = slot.staffIds.includes(row.staffId)
        ? row.staffId
        : slot.staffIds[0];
      const q = new URLSearchParams({
        staff: who,
        start: slot.start.toISOString(),
      });
      return {
        label: `${formatInstant(slot.start, biz.timezone, "day-time")} with ${name.get(who)}`,
        href: absoluteUrl(`${book}/details?${q}`),
      };
    },
  );
  return { reason, options, allTimes };
}

type Kind =
  "confirmation" | "reschedule" | "reassign" | "reminder" | "cancellation";

/**
 * Sends one booking email if the booking is still in the state the email is
 * about. Returns when the appointment starts, or null if nothing was sent.
 */
export async function sendBookingEmail(
  { db, mailer }: Deps,
  bookingId: string,
  kind: Kind,
  opts: {
    expectedStart?: string;
    refundKobo?: number;
    keptKobo?: number;
    /** For "reassign": who the booking was with. */
    fromStaffName?: string;
  } = {},
): Promise<{ startsAt: string; sent: boolean } | null> {
  const loaded = await loadBooking(db, bookingId);
  if (!loaded) return null;
  const { row, data } = loaded;
  // Booked at the desk without an email: there's no one to write to.
  if (!row.customerEmail) return null;
  // Demo bookings: only those within the day's email caps, and no reminders.
  if (!row.emailCustomer) return null;
  if (row.isDemo && kind === "reminder") return null;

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

  const byBusiness =
    kind === "cancellation" ? await businessCancellation(db, row) : null;

  const content = await renderEmail(
    kind === "confirmation" ? (
      <BookingConfirmedEmail b={data} />
    ) : kind === "reschedule" ? (
      <BookingConfirmedEmail b={data} moved />
    ) : kind === "reassign" ? (
      <BookingConfirmedEmail
        b={data}
        reassignedFrom={opts.fromStaffName ?? "The person you booked with"}
      />
    ) : kind === "reminder" ? (
      <BookingReminderEmail b={data} />
    ) : (
      <BookingCancelledEmail
        b={data}
        refundKobo={opts.refundKobo}
        keptKobo={opts.keptKobo}
        byBusiness={byBusiness ?? undefined}
      />
    ),
  );
  // The day and time make each booking's subject its own, so Gmail doesn't
  // thread different bookings together and fold their buttons away as
  // "quoted text".
  const prefix = {
    confirmation: "Booked",
    reschedule: "Moved",
    reassign: "Updated",
    reminder: "Reminder",
    cancellation: "Cancelled",
  }[kind];
  const subject = `${row.isDemo ? "Demo: " : ""}${prefix}: ${data.serviceName} at ${data.businessName}, ${formatInstant(data.startsAt, data.timezone, "day-time")}`;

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

/**
 * Emails the team about a confirmed booking: the staff member it's with, and
 * a copy for the owner, each with a button that opens it in the dashboard.
 * Returns how many were sent, or null if the booking isn't confirmed now.
 */
export async function sendTeamBookingEmails(
  { db, mailer }: Deps,
  bookingId: string,
  opts: {
    byUserId?: string;
    reassignedFrom?: string;
    kind?: TeamEmailKind;
    /** A move: the old start, and the new one it was moved to. */
    movedFrom?: string;
    startsAt?: string;
  } = {},
): Promise<{ sent: number } | null> {
  const kind = opts.kind ?? "new";
  const loaded = await loadBooking(db, bookingId);
  if (!loaded) return null;
  const { row, data } = loaded;
  // The demo's team are sample people with no real inboxes.
  if (row.isDemo) return { sent: 0 };
  // Only if it's still as the email describes it.
  if (row.status !== (kind === "cancelled" ? "cancelled" : "confirmed"))
    return null;
  if (
    kind === "moved" &&
    opts.startsAt &&
    row.startsAt.getTime() !== new Date(opts.startsAt).getTime()
  )
    return null;

  const [withStaff] = await db
    .select({ userId: user.id, email: user.email })
    .from(staff)
    .innerJoin(user, eq(user.id, staff.userId))
    .where(eq(staff.id, row.staffId));
  const owners = await db
    .select({ userId: user.id, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(eq(member.organizationId, row.businessId), eq(member.role, "owner")),
    );
  const [settings] = await db
    .select({ ownerEmailCopies: business.ownerEmailCopies })
    .from(business)
    .where(eq(business.id, row.businessId));
  const to = teamRecipients({
    staff: withStaff ?? null,
    owners,
    byUserId: opts.byUserId,
    ownerCopies: settings?.ownerEmailCopies ?? true,
  });
  if (!to.length) return { sent: 0 };

  // How it came in, as the booking's history puts it.
  const history = (type: string) =>
    db
      .select({
        type: bookingEvent.type,
        toStatus: bookingEvent.toStatus,
        actorType: bookingEvent.actorType,
        actorName: user.name,
        data: bookingEvent.data,
      })
      .from(bookingEvent)
      .leftJoin(user, eq(user.id, bookingEvent.actorId))
      .where(
        and(eq(bookingEvent.bookingId, bookingId), eq(bookingEvent.type, type)),
      )
      .orderBy(desc(bookingEvent.at))
      .limit(1);
  const [cancelled] = kind === "cancelled" ? await history("cancelled") : [];
  const [created] = await db
    .select({
      type: bookingEvent.type,
      toStatus: bookingEvent.toStatus,
      actorType: bookingEvent.actorType,
      actorName: user.name,
      data: bookingEvent.data,
    })
    .from(bookingEvent)
    .leftJoin(user, eq(user.id, bookingEvent.actorId))
    .where(
      and(
        eq(bookingEvent.bookingId, bookingId),
        eq(bookingEvent.type, "created"),
      ),
    )
    .limit(1);
  const source =
    created && (created.data as { via?: string } | null)?.via === "dashboard"
      ? describeEvent(created)
      : "Booked online";

  const day = instantToWallClock(row.startsAt, row.timezone).date;
  const b = {
    ...data,
    customerPhone: row.customerPhone,
    customerEmail: row.customerEmail,
    source,
    dashboardLink: absoluteUrl(`/dashboard?day=${day}&booking=${row.id}`),
    reassignedFrom: opts.reassignedFrom,
    movedFrom: opts.movedFrom ? new Date(opts.movedFrom) : undefined,
    cancelledLine: cancelled ? describeEvent(cancelled) + "." : undefined,
  };
  const when = formatInstant(row.startsAt, row.timezone, "day-time");
  let sent = 0;
  for (const r of to) {
    const content = await renderEmail(
      <TeamBookingEmail b={b} forStaff={r.forStaff} kind={kind} />,
    );
    const prefix =
      kind === "cancelled"
        ? "Cancelled"
        : kind === "moved"
          ? "Moved"
          : opts.reassignedFrom
            ? "Handed over"
            : "New booking";
    const subject = r.forStaff
      ? `${prefix}: ${row.customerName}, ${row.serviceName}, ${when}`
      : `${prefix} for ${row.staffName}: ${row.customerName}, ${row.serviceName}, ${when}`;
    const result = await mailer.send({
      to: r.email,
      subject,
      fromName: `${row.businessName} on OpenHour`,
      ...content,
    });
    if (result.sent) sent++;
  }
  await db.insert(bookingEvent).values({
    bookingId,
    type: "team_email",
    actorType: "system",
    data: { sent: sent > 0, count: sent, kind },
  });
  return { sent };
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

  /**
   * Same time, someone else: one email with the updated calendar entry. The
   * reminder already planned still goes, and names whoever it's with by then.
   */
  const reassignedEmail = inngest.createFunction(
    {
      id: "booking-reassigned-email",
      triggers: [{ event: "booking/reassigned" }],
      cancelOn: [{ event: "booking/cancelled", match: "data.bookingId" }],
    },
    async ({ event, step }) => {
      const { bookingId, fromStaffName } =
        event.data as BookingReassigned["data"];
      return step.run("send-reassign", () =>
        sendBookingEmail(deps, bookingId, "reassign", { fromStaffName }),
      );
    },
  );

  /** The staff member and the owner hear about a booking. */
  const teamEmail = inngest.createFunction(
    {
      id: "booking-team-email",
      triggers: [{ event: "booking/team" }],
      // Online bookings can be reported confirmed more than once.
      // One per booking and change: online bookings can be reported
      // confirmed more than once.
      idempotency:
        'event.data.bookingId + ":" + (has(event.data.kind) ? event.data.kind : "new") + ":" + (has(event.data.reassignedFrom) ? event.data.reassignedFrom : "") + ":" + (has(event.data.startsAt) ? event.data.startsAt : "")',
    },
    async ({ event, step }) => {
      const { bookingId, ...opts } = event.data as BookingForTeam["data"];
      return step.run("send-team", () =>
        sendTeamBookingEmails(deps, bookingId, opts),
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

  return [
    bookingEmails,
    rescheduledEmails,
    reassignedEmail,
    cancellationEmail,
    inviteEmail,
    teamEmail,
  ];
}
