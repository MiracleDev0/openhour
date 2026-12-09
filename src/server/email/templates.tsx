import "server-only";
// The emails, written with React Email. Plain layout, the app's colours, and
// a text version of each for clients that don't show HTML.
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { render, toPlainText } from "@react-email/render";
import type { ReactNode } from "react";
import { formatNaira } from "@/core/money";
import { formatInstant, zoneCity } from "@/core/time";

const color = {
  paper: "#f7f5f0",
  surface: "#ffffff",
  ink: "#1c1b18",
  ink2: "#57544c",
  rule: "#e2ddd2",
  ledger: "#1f4d3a",
  held: "#8f530a",
};
const font =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export type BookingEmailData = {
  businessName: string;
  businessPhone: string | null;
  businessAddress: string | null;
  serviceName: string;
  staffName: string;
  customerName: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  priceKobo: number;
  depositKobo: number;
  depositPaid: boolean;
  /** The customer's private booking page. */
  link: string;
  /** A sample business in the OpenHour demo. */
  demo?: boolean;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0];

function Layout({
  preview,
  children,
  footer,
  demo,
}: {
  preview: string;
  children: ReactNode;
  footer: string;
  demo?: boolean;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: color.paper,
          color: color.ink,
          fontFamily: font,
          margin: 0,
          padding: "24px 0",
        }}
      >
        <Container style={{ maxWidth: 520, padding: "0 20px" }}>
          {demo ? (
            <Text
              style={{
                backgroundColor: color.surface,
                border: `1px solid ${color.rule}`,
                borderRadius: 4,
                color: color.ink2,
                fontSize: 13,
                lineHeight: "18px",
                margin: "0 0 16px",
                padding: "8px 12px",
              }}
            >
              This is from the OpenHour demo. The business is a sample and no
              appointment was really made.
            </Text>
          ) : null}
          {children}
          <Hr style={{ borderColor: color.rule, margin: "28px 0 12px" }} />
          <Text style={{ color: color.ink2, fontSize: 12, lineHeight: "18px" }}>
            {footer}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const h1 = {
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: 28,
  fontWeight: 400,
  lineHeight: "34px",
  margin: "8px 0 12px",
};
const p = { fontSize: 15, lineHeight: "22px", margin: "0 0 12px" };
const label = {
  color: color.ink2,
  fontSize: 13,
  margin: "0 0 2px",
  lineHeight: "18px",
};
const value = { fontSize: 15, margin: "0 0 12px", lineHeight: "22px" };
const button = {
  backgroundColor: color.ink,
  borderRadius: 4,
  color: color.paper,
  display: "inline-block",
  fontSize: 15,
  fontWeight: 600,
  padding: "12px 20px",
  textDecoration: "none",
};

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <Text style={label}>{name}</Text>
      <Text style={value}>{children}</Text>
    </>
  );
}

function Details({ b, accent }: { b: BookingEmailData; accent: string }) {
  const rest = b.priceKobo - b.depositKobo;
  return (
    <Section
      style={{
        backgroundColor: color.surface,
        border: `1px solid ${color.rule}`,
        borderLeft: `4px solid ${accent}`,
        borderRadius: 6,
        padding: "16px 20px 4px",
        margin: "16px 0 20px",
      }}
    >
      <Row name="When">
        {formatInstant(b.startsAt, b.timezone, "long")}
        <br />
        {formatInstant(b.startsAt, b.timezone)}–
        {formatInstant(b.endsAt, b.timezone)} ({zoneCity(b.timezone)} time)
      </Row>
      <Row name="What">
        {b.serviceName} with {b.staffName}
      </Row>
      <Row name="Where">
        {b.businessName}
        {b.businessAddress ? (
          <>
            <br />
            {b.businessAddress}
          </>
        ) : null}
      </Row>
      <Row name="Price">
        {!b.depositKobo
          ? `${formatNaira(b.priceKobo)}, paid there`
          : `${formatNaira(b.depositKobo)} deposit${b.depositPaid ? " paid" : ""}${rest > 0 ? `, ${formatNaira(rest)} there` : ""}`}
      </Row>
    </Section>
  );
}

const contactLine = (b: BookingEmailData) =>
  b.businessPhone
    ? `Need to change or cancel? Call ${b.businessName} on ${b.businessPhone}.`
    : `Need to change or cancel? Contact ${b.businessName}.`;

const footerFor = (b: BookingEmailData) =>
  `You're getting this because you booked with ${b.businessName} on OpenHour. Your booking page has the details at any time.`;

export function BookingConfirmedEmail({
  b,
  moved = false,
  reassignedFrom,
}: {
  b: BookingEmailData;
  /** The booking moved to this new time. */
  moved?: boolean;
  /** Same time, now with someone else: who it was with before. */
  reassignedFrom?: string;
}) {
  const when = `${formatInstant(b.startsAt, b.timezone, "long")} at ${formatInstant(b.startsAt, b.timezone)}`;
  return (
    <Layout
      preview={`${b.serviceName} on ${when}`}
      footer={footerFor(b)}
      demo={b.demo}
    >
      <Text style={{ ...label, color: color.ledger, fontWeight: 600 }}>
        {reassignedFrom
          ? "Booking updated"
          : moved
            ? "Booking moved"
            : "Booking confirmed"}
      </Text>
      <Heading as="h1" style={h1}>
        {reassignedFrom
          ? `Same time, now with ${b.staffName}.`
          : moved
            ? `Your new time, ${firstName(b.customerName)}.`
            : `You're booked, ${firstName(b.customerName)}.`}
      </Heading>
      <Text style={p}>
        {reassignedFrom
          ? `${reassignedFrom} isn't available then, so ${b.staffName} will look after you instead. Nothing else has changed: ${b.businessName} is still expecting you on ${when}. `
          : `${b.businessName} is expecting you on ${when}. `}
        {moved || reassignedFrom
          ? "The attached file updates the entry in your calendar."
          : "The attached file adds it to your calendar."}
      </Text>
      <Details b={b} accent={color.ledger} />
      <Button href={b.link} style={button}>
        View your booking
      </Button>
      <Text style={{ ...p, marginTop: 20 }}>{contactLine(b)}</Text>
    </Layout>
  );
}

export function BookingReminderEmail({ b }: { b: BookingEmailData }) {
  const time = formatInstant(b.startsAt, b.timezone);
  return (
    <Layout
      preview={`${b.serviceName} at ${time}, ${formatInstant(b.startsAt, b.timezone, "long")}`}
      footer={footerFor(b)}
      demo={b.demo}
    >
      <Text style={{ ...label, color: color.ledger, fontWeight: 600 }}>
        Reminder
      </Text>
      <Heading as="h1" style={h1}>
        See you soon, {firstName(b.customerName)}.
      </Heading>
      <Text style={p}>
        Your {b.serviceName} with {b.staffName} is at {time} on{" "}
        {formatInstant(b.startsAt, b.timezone, "long")}.
      </Text>
      <Details b={b} accent={color.ledger} />
      <Button href={b.link} style={button}>
        View your booking
      </Button>
      <Text style={{ ...p, marginTop: 20 }}>{contactLine(b)}</Text>
    </Layout>
  );
}

/** A nearby free time, linked straight to booking it. */
export type RebookOption = { label: string; href: string };

export function BookingCancelledEmail({
  b,
  refundKobo,
  keptKobo,
  byBusiness,
}: {
  b: BookingEmailData;
  /** Set when the deposit is going back. */
  refundKobo?: number;
  /** Set when they cancelled inside the window and the deposit is kept. */
  keptKobo?: number;
  /**
   * Set when the business called it off rather than the customer: the email
   * says sorry, gives their reason and offers the nearest free times.
   */
  byBusiness?: {
    reason: string | null;
    options: RebookOption[];
    /** The service's page, for every other time. */
    allTimes: string;
  };
}) {
  const when = `${formatInstant(b.startsAt, b.timezone, "long")} at ${formatInstant(b.startsAt, b.timezone)}`;
  const money = refundKobo
    ? ` Your ${formatNaira(refundKobo)} deposit is being refunded in full; it can take a few days to show.`
    : keptKobo
      ? ` As it was cancelled inside ${b.businessName}'s free-cancellation window, the ${formatNaira(keptKobo)} deposit isn't refunded.`
      : "";
  return (
    <Layout
      preview={
        byBusiness
          ? `Sorry: ${b.businessName} had to cancel your ${b.serviceName}`
          : `Your ${b.serviceName} booking with ${b.businessName} is cancelled`
      }
      footer={footerFor(b)}
      demo={b.demo}
    >
      <Text style={{ ...label, color: color.held, fontWeight: 600 }}>
        Cancelled
      </Text>
      <Heading as="h1" style={h1}>
        {byBusiness
          ? `We're sorry, ${firstName(b.customerName)}.`
          : "Your booking is cancelled."}
      </Heading>
      {byBusiness ? (
        <Text style={p}>
          {b.businessName} had to cancel your {b.serviceName} on {when}.
          {byBusiness.reason
            ? ` Their reason: “${byBusiness.reason.replace(/[.!?]+$/, "")}”.`
            : ""}
          {money}
        </Text>
      ) : (
        <Text style={p}>
          {firstName(b.customerName)}, your {b.serviceName} with{" "}
          {b.businessName} on {when} won&apos;t go ahead.
          {money}
        </Text>
      )}
      <Details b={b} accent={color.held} />
      {byBusiness ? (
        <Section style={{ margin: "0 0 20px" }}>
          <Text style={{ ...p, fontWeight: 600 }}>
            {byBusiness.options.length
              ? "Book again in one tap. The nearest free times:"
              : "Book another time when it suits you."}
          </Text>
          {byBusiness.options.map((o) => (
            <Button
              key={o.href}
              href={o.href}
              style={{
                ...button,
                display: "block",
                margin: "0 0 8px",
                textAlign: "center",
              }}
            >
              {o.label}
            </Button>
          ))}
          <Text style={{ ...p, marginTop: 12 }}>
            <Link
              href={byBusiness.allTimes}
              style={{ color: color.ink, textDecoration: "underline" }}
            >
              See all times for {b.serviceName}
            </Link>
          </Text>
        </Section>
      ) : null}
      <Text style={p}>
        {b.businessPhone
          ? `Questions? Call ${b.businessName} on ${b.businessPhone}.`
          : `Questions? Contact ${b.businessName}.`}
      </Text>
    </Layout>
  );
}

export type InviteEmailData = {
  businessName: string;
  inviterName: string;
  staffName: string;
  link: string;
  expiresAt: Date;
  timezone: string;
};

export function StaffInviteEmail({ i }: { i: InviteEmailData }) {
  const until = formatInstant(i.expiresAt, i.timezone, "long");
  return (
    <Layout
      preview={`${i.inviterName} invited you to ${i.businessName} on OpenHour`}
      footer={`${i.inviterName} sent this from OpenHour. If you weren't expecting it, you can ignore it.`}
    >
      <Heading as="h1" style={h1}>
        Join {i.businessName} on OpenHour
      </Heading>
      <Text style={p}>
        Hi {firstName(i.staffName)}, {i.inviterName} has invited you to see your
        bookings and hours at {i.businessName}.
      </Text>
      <Button href={i.link} style={button}>
        Accept invite
      </Button>
      <Text style={{ ...p, marginTop: 20, color: color.ink2, fontSize: 13 }}>
        The link works until {until}. Sign in or create an account with this
        email address to accept it.
      </Text>
    </Layout>
  );
}

export type TeamBookingEmailData = BookingEmailData & {
  customerPhone: string | null;
  customerEmail: string | null;
  /** "Booked online", "Walk-in, added by Grace Bello", … */
  source: string;
  /** Opens the booking in the dashboard. */
  dashboardLink: string;
  /** Set when it was handed over from someone else. */
  reassignedFrom?: string;
  /** A move: when it was before. */
  movedFrom?: Date;
  /** A cancellation: "Cancelled by the customer: running late", … */
  cancelledLine?: string;
};

export type TeamEmailKind = "new" | "moved" | "cancelled";

/**
 * To the team: the staff member it's with, or the owner's copy. `forStaff`
 * says which, so the wording fits whoever reads it.
 */
export function TeamBookingEmail({
  b,
  forStaff,
  kind = "new",
}: {
  b: TeamBookingEmailData;
  forStaff: boolean;
  kind?: TeamEmailKind;
}) {
  const when = `${formatInstant(b.startsAt, b.timezone, "day-time")}`;
  const whose = forStaff ? "Your" : `${b.staffName}'s`;
  const title =
    kind === "cancelled"
      ? `${whose} booking with ${b.customerName} is cancelled`
      : kind === "moved"
        ? `${whose} booking with ${b.customerName} has moved`
        : b.reassignedFrom
          ? forStaff
            ? `${b.customerName} is now with you`
            : `${b.customerName} is now with ${b.staffName}`
          : forStaff
            ? `New booking: ${b.customerName}`
            : `${b.staffName} has a new booking`;
  const accent = kind === "cancelled" ? color.held : color.ledger;
  const rest = b.priceKobo - b.depositKobo;
  return (
    <Layout
      preview={`${b.serviceName} with ${b.customerName}, ${when}`}
      footer={
        forStaff
          ? `You're getting this because you're on the team at ${b.businessName} on OpenHour.`
          : `You're getting this copy because you own ${b.businessName} on OpenHour.`
      }
    >
      <Text style={{ ...label, color: accent, fontWeight: 600 }}>
        {kind === "cancelled"
          ? "Booking cancelled"
          : kind === "moved"
            ? "Booking moved"
            : b.reassignedFrom
              ? "Booking handed over"
              : "New booking"}
      </Text>
      <Heading as="h1" style={h1}>
        {title}
      </Heading>
      {kind === "cancelled" ? (
        <Text style={p}>
          {b.cancelledLine ?? "It was cancelled."} The time is free again.
        </Text>
      ) : kind === "moved" && b.movedFrom ? (
        <Text style={p}>
          It was {formatInstant(b.movedFrom, b.timezone, "day-time")}. The new
          time is below, and the customer has been told.
        </Text>
      ) : b.reassignedFrom ? (
        <Text style={p}>
          It was with {b.reassignedFrom}, who isn&apos;t available then. Same
          time; the customer has been told.
        </Text>
      ) : null}
      <Section
        style={{
          backgroundColor: color.surface,
          border: `1px solid ${color.rule}`,
          borderLeft: `4px solid ${accent}`,
          borderRadius: 6,
          padding: "16px 20px 4px",
          margin: "16px 0 20px",
        }}
      >
        <Row name="When">
          {formatInstant(b.startsAt, b.timezone, "long")}
          <br />
          {formatInstant(b.startsAt, b.timezone)}–
          {formatInstant(b.endsAt, b.timezone)} ({zoneCity(b.timezone)} time)
        </Row>
        <Row name="What">
          {b.serviceName} with {b.staffName}
        </Row>
        <Row name="Customer">
          {b.customerName}
          {b.customerPhone ? (
            <>
              <br />
              {b.customerPhone}
            </>
          ) : null}
          {b.customerEmail ? (
            <>
              <br />
              {b.customerEmail}
            </>
          ) : null}
        </Row>
        <Row name="Price">
          {!b.depositKobo
            ? `${formatNaira(b.priceKobo)}, paid there`
            : `${formatNaira(b.depositKobo)} deposit${b.depositPaid ? " paid" : ""}${rest > 0 ? `, ${formatNaira(rest)} there` : ""}`}
        </Row>
        <Row name="How">{b.source}</Row>
      </Section>
      <Button href={b.dashboardLink} style={button}>
        Open in OpenHour
      </Button>
    </Layout>
  );
}

/** HTML and a plain-text version of an email. */
export async function renderEmail(node: ReactNode) {
  const html = await render(node);
  return { html, text: toPlainText(html) };
}
