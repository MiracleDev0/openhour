// OpenHour's own tables. Every business-owned row carries business_id.
// Money is whole kobo; instants are timestamptz in UTC; opening hours are
// wall-clock minutes in the business's time zone.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  jsonb,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  uniqueIndex,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { BOOKING_STATUSES, type BookingStatus } from "@/core/booking-state";
import { invitation, organization, user } from "./auth";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** A half-open [start, end) range of instants, stored as tstzrange. */
export type Period = { start: Date; end: Date };

export const tstzrange = customType<{ data: Period; driverData: string }>({
  dataType: () => "tstzrange",
  toDriver: ({ start, end }) => `[${start.toISOString()},${end.toISOString()})`,
  fromDriver: (value) => {
    const match = /^[[(]"?([^",]+)"?,"?([^")]+)"?[\])]$/.exec(value);
    if (!match) throw new Error(`Unexpected tstzrange value: ${value}`);
    return { start: new Date(match[1]), end: new Date(match[2]) };
  },
});

/**
 * Booking links a business used before it changed its link. Opening one
 * redirects to the current link, and no other business can take it, so
 * old flyers, posts and emails keep reaching the right place.
 */
export const previousSlug = pgTable(
  "previous_slug",
  {
    slug: text("slug").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    changedAt: createdAt(),
  },
  (t) => [index("previous_slug_business_idx").on(t.businessId)],
);

/** Settings for one business. Shares its id with the Better Auth organization. */
export const business = pgTable(
  "business",
  {
    id: text("id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** IANA zone, e.g. Africa/Lagos. Opening hours are read in this zone. */
    timezone: text("timezone").notNull().default("Africa/Lagos"),
    currency: text("currency").notNull().default("NGN"),
    about: text("about"),
    address: text("address"),
    phone: text("phone"),
    /** Gap between offered start times. */
    slotIntervalMin: smallint("slot_interval_min").notNull().default(15),
    /** How soon a customer can book, e.g. 120 = at least 2 hours ahead. */
    minNoticeMin: integer("min_notice_min").notNull().default(120),
    /** How far ahead a customer can book. */
    maxAdvanceDays: smallint("max_advance_days").notNull().default(60),
    /** Free cancellation up to this many hours before. */
    cancelWindowHours: smallint("cancel_window_hours").notNull().default(24),
    /**
     * The owner gets a copy of every booking, move and cancellation email the
     * team gets. Bookings with the owner themselves are always emailed.
     */
    ownerEmailCopies: boolean("owner_email_copies").notNull().default(true),
    /**
     * A sample business for visitors to try. Reset every night; its team
     * isn't emailed, and payments only ever use Paystack's test mode.
     */
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "business_slot_interval_check",
      sql`${t.slotIntervalMin} in (5, 10, 15, 20, 30, 60)`,
    ),
    check(
      "business_min_notice_check",
      sql`${t.minNoticeMin} between 0 and 10080`,
    ),
    check(
      "business_max_advance_check",
      sql`${t.maxAdvanceDays} between 1 and 365`,
    ),
    check(
      "business_cancel_window_check",
      sql`${t.cancelWindowHours} between 0 and 720`,
    ),
  ],
);

/** Someone customers can be booked with. user_id is null for staff who don't sign in. */
export const staff = pgTable(
  "staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: text("business_id")
      .notNull()
      .references(() => business.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    displayName: text("display_name").notNull(),
    /** Calendar colour, a token name such as "ledger". */
    colour: text("colour").notNull().default("ledger"),
    active: boolean("active").notNull().default(true),
    /**
     * Suspended from this instant, until suspendedUntil (null: until the
     * owner or a manager lifts it). They can't be booked or sign in then.
     */
    suspendedFrom: timestamp("suspended_from", { withTimezone: true }),
    suspendedUntil: timestamp("suspended_until", { withTimezone: true }),
    /** Private, for the owner and managers; never shown to customers. */
    suspensionNote: text("suspension_note"),
    /** "owner" or "manager": a manager can't lift the owner's suspension. */
    suspendedByRole: text("suspended_by_role"),
    /**
     * When they left the business. Kept, not deleted, so past bookings still
     * say who did them; they no longer sign in, take bookings or show in the team.
     */
    leftAt: timestamp("left_at", { withTimezone: true }),
    position: smallint("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("staff_business_id_idx").on(t.businessId),
    index("staff_user_id_idx").on(t.userId),
  ],
);

export const service = pgTable(
  "service",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: text("business_id")
      .notNull()
      .references(() => business.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    durationMin: smallint("duration_min").notNull(),
    priceKobo: integer("price_kobo").notNull(),
    depositKobo: integer("deposit_kobo").notNull().default(0),
    bufferBeforeMin: smallint("buffer_before_min").notNull().default(0),
    bufferAfterMin: smallint("buffer_after_min").notNull().default(0),
    active: boolean("active").notNull().default(true),
    position: smallint("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("service_business_id_idx").on(t.businessId),
    check("service_duration_check", sql`${t.durationMin} between 5 and 720`),
    check("service_price_check", sql`${t.priceKobo} >= 0`),
    check(
      "service_deposit_check",
      sql`${t.depositKobo} >= 0 and ${t.depositKobo} <= ${t.priceKobo}`,
    ),
    check(
      "service_buffers_check",
      sql`${t.bufferBeforeMin} between 0 and 240 and ${t.bufferAfterMin} between 0 and 240`,
    ),
  ],
);

/** Which staff offer which services. */
export const staffService = pgTable(
  "staff_service",
  {
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => service.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.staffId, t.serviceId] }),
    index("staff_service_service_id_idx").on(t.serviceId),
  ],
);

/**
 * Weekly opening hours for one staff member: on `weekday` (1 = Monday … 7 =
 * Sunday, ISO), working from start_min to end_min, in wall-clock minutes of
 * the business's time zone (540–1080 = 09:00–18:00). A day can have several rows.
 */
export const availabilityRule = pgTable(
  "availability_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    startMin: smallint("start_min").notNull(),
    endMin: smallint("end_min").notNull(),
    effectiveFrom: date("effective_from").notNull().defaultNow(),
    effectiveTo: date("effective_to"),
  },
  (t) => [
    index("availability_rule_staff_id_idx").on(t.staffId),
    check("availability_rule_weekday_check", sql`${t.weekday} between 1 and 7`),
    check(
      "availability_rule_minutes_check",
      sql`${t.startMin} >= 0 and ${t.endMin} <= 1440 and ${t.startMin} < ${t.endMin}`,
    ),
  ],
);

/** Holidays, breaks and sick days. */
export const timeOff = pgTable(
  "time_off",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    period: tstzrange("period").notNull(),
    reason: text("reason"),
    /** "owner" or "manager": a manager can't remove what the owner added. */
    addedByRole: text("added_by_role"),
    createdAt: createdAt(),
  },
  (t) => [
    index("time_off_staff_id_idx").on(t.staffId),
    index("time_off_period_idx").using("gist", t.period),
  ],
);

/**
 * Which staff profile an invitation is for. Better Auth owns the invitation
 * table, so the link lives here. Accepting the invitation sets staff.user_id.
 */
export const staffInvitation = pgTable(
  "staff_invitation",
  {
    invitationId: text("invitation_id")
      .primaryKey()
      .references(() => invitation.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
  },
  (t) => [index("staff_invitation_staff_id_idx").on(t.staffId)],
);

/** Someone who has booked. One row per email per business; no account needed. */
export const customer = pgTable(
  "customer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: text("business_id")
      .notNull()
      .references(() => business.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Optional: someone booked at the desk or by phone may not give one.
    email: text("email"),
    phone: text("phone").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("customer_business_email_unique").on(
      t.businessId,
      sql`lower(${t.email})`,
    ),
  ],
);

export { BOOKING_STATUSES, type BookingStatus };

/**
 * An appointment. `blocked` is the time it takes up for the staff member,
 * buffers included; the `booking_no_overlap` exclusion constraint (added in
 * the migration, as Drizzle can't express it) stops two held or confirmed
 * bookings for one person overlapping.
 */
export const booking = pgTable(
  "booking",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: text("business_id")
      .notNull()
      .references(() => business.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => service.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "restrict" }),
    /**
     * The name given for this booking. One customer record per email can
     * cover several people (a parent booking for two children), and the
     * record keeps only the latest name; this keeps each booking's own.
     */
    customerName: text("customer_name").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    blocked: tstzrange("blocked").notNull(),
    status: text("status", { enum: BOOKING_STATUSES }).notNull(),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    /** Copied from the service when booked, so later price changes don't rewrite history. */
    priceKobo: integer("price_kobo").notNull(),
    depositKobo: integer("deposit_kobo").notNull().default(0),
    /** SHA-256 of the private link token; the token itself is never stored. */
    /**
     * Whether the customer is emailed about this booking. Off for demo
     * bookings past the day's limits, so the demo can't be used to spam.
     */
    emailCustomer: boolean("email_customer").notNull().default(true),
    manageTokenHash: text("manage_token_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("booking_business_starts_idx").on(t.businessId, t.startsAt),
    index("booking_staff_starts_idx").on(t.staffId, t.startsAt),
    index("booking_status_hold_idx").on(t.status, t.holdExpiresAt),
    uniqueIndex("booking_idempotency_unique").on(
      t.businessId,
      t.idempotencyKey,
    ),
    uniqueIndex("booking_manage_token_unique").on(t.manageTokenHash),
    check(
      "booking_status_check",
      sql`${t.status} in ('held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired')`,
    ),
    check("booking_times_check", sql`${t.startsAt} < ${t.endsAt}`),
    check(
      "booking_money_check",
      sql`${t.depositKobo} >= 0 and ${t.depositKobo} <= ${t.priceKobo}`,
    ),
  ],
);

/** Append-only history of each booking; powers the booking timeline. */
export const bookingEvent = pgTable(
  "booking_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => booking.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    /** "customer", "staff", "owner" or "system". */
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    data: jsonb("data"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("booking_event_booking_idx").on(t.bookingId, t.at)],
);

export const PAYMENT_STATUSES = [
  "pending", // checkout started, nothing paid yet
  "success", // paid, and the booking holds it
  "failed",
  "refund_due", // paid, but the booking couldn't be kept; refund not yet sent
  "refunded",
] as const;

/** One Paystack transaction for a booking's deposit. */
export const payment = pgTable(
  "payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => booking.id, { onDelete: "restrict" }),
    /** Our reference, sent to Paystack and echoed back in webhooks. */
    reference: text("reference").notNull(),
    amountKobo: integer("amount_kobo").notNull(),
    status: text("status", { enum: PAYMENT_STATUSES })
      .notNull()
      .default("pending"),
    /** Checkout link and what Paystack said when it was paid or refunded. */
    providerData: jsonb("provider_data")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("payment_reference_unique").on(t.reference),
    index("payment_booking_idx").on(t.bookingId),
    check(
      "payment_status_check",
      sql`${t.status} in ('pending', 'success', 'failed', 'refund_due', 'refunded')`,
    ),
    check("payment_amount_check", sql`${t.amountKobo} > 0`),
  ],
);

/**
 * Every webhook delivery we've accepted. The unique key makes a repeated
 * delivery of the same event a no-op (plan §7.4).
 */
export const webhookEvent = pgTable(
  "webhook_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    eventKey: text("event_key").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Set once handled; an unprocessed row is retried on the next delivery. */
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("webhook_event_unique").on(t.provider, t.eventKey)],
);
