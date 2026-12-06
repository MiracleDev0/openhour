import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatNaira } from "@/core/money";
import { formatInstant, zoneCity } from "@/core/time";
import { getBookingByToken } from "@/features/booking/queries";
import { buttonVariants } from "@/ui/button";

export const metadata: Metadata = {
  title: "You're booked",
  // A private link: never index it.
  robots: { index: false, follow: false },
};

type Props = PageProps<"/[business]/booked/[token]">;

async function Confirmation({ params }: Props) {
  await connection();
  const { business: slug, token } = await params;
  const b = await getBookingByToken(slug, token);
  if (!b) notFound();
  const firstName = b.customerName.split(" ")[0];

  return (
    <>
      <header className="mb-6 border-b border-rule pb-5">
        <p className="text-xs font-medium text-ledger">Booking confirmed</p>
        <h1 className="mt-2 font-display text-display-lg break-words">
          You&apos;re booked, {firstName}.
        </h1>
        <p className="mt-2 text-ink-2">
          Save this page or take a screenshot. It&apos;s your record of the
          booking.
        </p>
      </header>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-md border border-l-4 border-rule border-l-ledger bg-surface p-5">
        <dt className="text-sm text-ink-2">Where</dt>
        <dd className="break-words">
          {b.businessName}
          {b.businessAddress ? (
            <span className="block text-sm text-ink-2">
              {b.businessAddress}
            </span>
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
        <dd className="tabular">{formatNaira(b.priceKobo)}, paid there</dd>
        <dt className="text-sm text-ink-2">Name</dt>
        <dd className="break-words">
          {b.customerName}
          <span className="block text-sm break-all text-ink-2">
            {b.customerEmail}
          </span>
        </dd>
      </dl>

      <p className="mt-6 text-sm text-ink-2">
        Need to change or cancel?{" "}
        {b.businessPhone ? (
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
        )}
      </p>
      <Link
        href={`/${b.businessSlug}`}
        className={buttonVariants({ variant: "secondary", className: "mt-6" })}
      >
        Book something else
      </Link>
    </>
  );
}

export default function ConfirmationPage(props: Props) {
  return (
    <Suspense
      fallback={<div aria-hidden className="h-96 rounded-sm bg-rule-2" />}
    >
      <Confirmation {...props} />
    </Suspense>
  );
}
