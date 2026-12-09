import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { formatNaira } from "@/core/money";
import { formatInstant, zoneCity } from "@/core/time";
import {
  cancelMyBooking,
  checkPayment,
  payDeposit,
} from "@/features/booking/actions";
import { CancelMyBooking } from "@/features/booking/components/manage-booking";
import { BookingSteps } from "@/features/booking/components/booking-steps";
import { ConfirmingPayment } from "@/features/booking/components/confirming-payment";
import { HoldCountdown } from "@/features/booking/components/hold-countdown";
import { PayDeposit } from "@/features/booking/components/pay-deposit";
import {
  getBookingByToken,
  type BookingByToken,
} from "@/features/booking/queries";
import { buttonVariants } from "@/ui/button";
import { redirectIfMoved } from "@/features/business/moved";

export const metadata: Metadata = {
  title: "Your booking",
  // A private link: never index it.
  robots: { index: false, follow: false },
};

type Props = PageProps<"/[business]/booked/[token]">;

function Summary({ b, accent }: { b: BookingByToken; accent: string }) {
  const paid = b.payment?.status === "success";
  return (
    <dl
      className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-md border border-l-4 border-rule bg-surface p-5 ${accent}`}
    >
      <dt className="text-sm text-ink-2">Where</dt>
      <dd className="break-words">
        {b.businessName}
        {b.businessAddress ? (
          <span className="block text-sm text-ink-2">{b.businessAddress}</span>
        ) : null}
      </dd>
      <dt className="text-sm text-ink-2">What</dt>
      <dd className="break-words">{b.serviceName}</dd>
      <dt className="text-sm text-ink-2">When</dt>
      <dd>
        <span className="block font-medium">
          {formatInstant(b.startsAt, b.timezone, "long")}
        </span>
        <span className="tabular">
          {formatInstant(b.startsAt, b.timezone)}–
          {formatInstant(b.endsAt, b.timezone)} ({zoneCity(b.timezone)} time)
        </span>
      </dd>
      <dt className="text-sm text-ink-2">With</dt>
      <dd>{b.staffName}</dd>
      <dt className="text-sm text-ink-2">Price</dt>
      <dd className="tabular">
        {!b.depositKobo ? (
          `${formatNaira(b.priceKobo)}, paid there`
        ) : (
          <>
            {formatNaira(b.depositKobo)} deposit{paid ? " paid" : " now"}
            {b.priceKobo > b.depositKobo
              ? `, ${formatNaira(b.priceKobo - b.depositKobo)} there`
              : ""}
          </>
        )}
      </dd>
      <dt className="text-sm text-ink-2">Name</dt>
      <dd className="break-words">
        {b.customerName}
        {b.customerEmail ? (
          <span className="block text-sm break-all text-ink-2">
            {b.customerEmail}
          </span>
        ) : null}
        {b.isDemo && !b.emailCustomer ? (
          <span className="mt-1 block text-sm text-ink-2">
            No emails for this booking: the demo sends only a few a day to each
            person.
          </span>
        ) : null}
      </dd>
    </dl>
  );
}

function Header({
  label,
  labelClass,
  title,
  children,
}: {
  label: ReactNode;
  labelClass: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 border-b border-rule pb-5">
      <p className={`text-xs font-medium ${labelClass}`}>{label}</p>
      <h1 className="mt-2 font-display text-display-lg break-words">{title}</h1>
      {children}
    </header>
  );
}

function Contact({ b }: { b: BookingByToken }) {
  return b.businessPhone ? (
    <>
      Call{" "}
      <a
        href={`tel:${b.businessPhone.replace(/[^+\d]/g, "")}`}
        className="text-ink underline underline-offset-4"
      >
        {b.businessPhone}
      </a>
      .
    </>
  ) : (
    `Contact ${b.businessName}.`
  );
}

/** Change or cancel, by the business's rules, said in plain words. */
function ManageSection({
  b,
  slug,
  token,
}: {
  b: BookingByToken;
  slug: string;
  token: string;
}) {
  const t = b.terms;
  if (!t.canCancel)
    return (
      <p className="mt-6 text-sm text-ink-2">
        Need anything? <Contact b={b} />
      </p>
    );
  const until = `${formatInstant(t.freeUntil, b.timezone)} on ${formatInstant(t.freeUntil, b.timezone, "long")}`;
  const consequence = t.free
    ? t.refundKobo
      ? `It's free to cancel now: your ${formatNaira(t.refundKobo)} deposit will be refunded in full.`
      : "It's free to cancel now."
    : t.keptKobo
      ? `It's less than ${b.cancelWindowHours} hours before your appointment, so your ${formatNaira(t.keptKobo)} deposit won't be refunded.`
      : "Nothing was paid, so cancelling costs you nothing.";
  return (
    <section aria-labelledby="manage-title" className="mt-8 space-y-4">
      <h2 id="manage-title" className="font-display text-xl">
        Need to change it?
      </h2>
      <p className="text-sm text-ink-2">
        {t.free ? (
          `You can move or cancel this booking for free until ${until}.`
        ) : (
          <>
            Free changes ended at {until}. Need to move it? <Contact b={b} />
          </>
        )}
      </p>
      <div className="flex flex-wrap items-start gap-3">
        {t.canReschedule ? (
          <Link
            href={`/${slug}/booked/${token}/change`}
            className={buttonVariants({ size: "lg" })}
          >
            Change time
          </Link>
        ) : null}
        <CancelMyBooking
          action={cancelMyBooking.bind(null, slug, token)}
          consequence={consequence}
        />
      </div>
    </section>
  );
}

async function Booking({ params, searchParams }: Props) {
  await connection();
  const [{ business: slug, token }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const b = await getBookingByToken(slug, token);
  if (!b) {
    await redirectIfMoved(slug, `/booked/${token}`, query);
    notFound();
  }
  const firstName = b.customerName.split(" ")[0];
  const time = formatInstant(b.startsAt, b.timezone);
  const bookAgain = (
    <Link
      href={`/${b.businessSlug}`}
      className={buttonVariants({ variant: "secondary", className: "mt-6" })}
    >
      Book something else
    </Link>
  );

  const moved = query.moved === "1";
  // Back from Paystack: Paystack adds ?reference= to the link.
  const reference =
    typeof query.reference === "string" ? query.reference : undefined;

  if (b.status === "held" && (reference || b.payment?.status === "success")) {
    return (
      <>
        <Header
          label={<BookingSteps step={4} deposit />}
          labelClass="text-ink-2"
          title={`Almost there, ${firstName}.`}
        />
        <div className="mb-6 rounded-md border border-rule bg-surface p-5">
          <ConfirmingPayment
            check={checkPayment.bind(
              null,
              slug,
              token,
              reference ?? b.payment?.reference ?? "",
            )}
          />
        </div>
        <Summary b={b} accent="border-l-held" />
      </>
    );
  }

  if (b.holdRunning && b.holdExpiresAt) {
    return (
      <>
        <Header
          label={<BookingSteps step={4} deposit />}
          labelClass="text-ink-2"
          title={`One last step, ${firstName}.`}
        >
          <p className="mt-2 text-ink-2">
            {b.businessName} asks for a {formatNaira(b.depositKobo)} deposit to
            confirm your booking. You&apos;ll pay on Paystack&apos;s secure
            page.
          </p>
        </Header>
        <div className="mb-6 space-y-4 rounded-md border border-held/40 bg-held-tint p-5">
          <HoldCountdown
            expiresAt={b.holdExpiresAt.toISOString()}
            time={time}
          />
          <PayDeposit
            action={payDeposit.bind(null, slug, token)}
            label={`Pay ${formatNaira(b.depositKobo)} deposit`}
          />
        </div>
        <Summary b={b} accent="border-l-held" />
      </>
    );
  }

  if (b.status === "held" || b.status === "expired") {
    const refunded = b.payment?.status === "refunded";
    const refunding = b.payment?.status === "refund_due";
    return (
      <>
        <Header
          label="Not booked"
          labelClass="text-held"
          title={
            refunded || refunding
              ? "Your deposit is on its way back."
              : "Your hold ran out."
          }
        >
          <p className="mt-2 text-ink-2">
            {refunded || refunding
              ? `Your payment arrived after the hold on ${time} ran out, and someone else had booked it by then. We've ${refunded ? "refunded" : "started refunding"} your ${formatNaira(b.payment!.amountKobo)} deposit; it can take a few days to show.`
              : `We held ${time} for 10 minutes, but the deposit wasn't paid in time, so the time is free again. Nothing was charged.`}
          </p>
        </Header>
        <Link
          href={`/${b.businessSlug}/book/${b.serviceId}`}
          className={buttonVariants({ size: "lg" })}
        >
          Choose a new time
        </Link>
      </>
    );
  }

  if (b.status === "cancelled") {
    return (
      <>
        <Header
          label="Cancelled"
          labelClass="text-held"
          title="This booking was cancelled."
        >
          {b.payment?.status === "refund_due" ||
          b.payment?.status === "refunded" ? (
            <p className="mt-2 text-ink-2">
              Your {formatNaira(b.payment.amountKobo)} deposit{" "}
              {b.payment.status === "refunded"
                ? "has been refunded"
                : "is being refunded"}
              ; it can take a few days to show.
            </p>
          ) : b.payment?.status === "success" ? (
            <p className="mt-2 text-ink-2">
              It was cancelled inside {b.businessName}&apos;s free-cancellation
              window, so the {formatNaira(b.payment.amountKobo)} deposit
              isn&apos;t refunded.
            </p>
          ) : null}
          <p className="mt-2 text-ink-2">
            Questions? <Contact b={b} />
          </p>
        </Header>
        {bookAgain}
      </>
    );
  }

  return (
    <>
      <Header
        label={moved ? "Booking moved" : "Booking confirmed"}
        labelClass="text-ledger"
        title={
          moved
            ? `Your new time, ${firstName}.`
            : `You're booked, ${firstName}.`
        }
      >
        <p className="mt-2 text-ink-2">
          {moved && b.emailCustomer
            ? "We've emailed you the new time, with a calendar update."
            : "Save this page or take a screenshot. It's your record of the booking."}
        </p>
      </Header>
      <Summary b={b} accent="border-l-ledger" />
      <ManageSection b={b} slug={slug} token={token} />
      {bookAgain}
    </>
  );
}

export default function BookingPage(props: Props) {
  return (
    <Suspense
      fallback={<div aria-hidden className="h-96 rounded-sm bg-rule-2" />}
    >
      <Booking {...props} />
    </Suspense>
  );
}
