import { randomBytes } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { nearestSlots } from "@/core/availability";
import { formatNaira } from "@/core/money";
import { formatInstant, instantToWallClock } from "@/core/time";
import { createBooking } from "@/features/booking/actions";
import { BookingSteps } from "@/features/booking/components/booking-steps";
import { DetailsForm } from "@/features/booking/components/details-form";
import { TimeZoneNote } from "@/features/booking/components/time-zone-note";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
} from "@/features/booking/queries";
import { buttonVariants } from "@/ui/button";
import { redirectIfMoved } from "@/features/business/moved";

export const metadata: Metadata = {
  title: "Your details",
  robots: { index: false },
};

type Props = PageProps<"/[business]/book/[service]/details">;

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

async function Details({ params, searchParams }: Props) {
  await connection();
  const [{ business: slug, service: serviceId }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const biz = await getBookingBusiness(slug);
  if (!biz) await redirectIfMoved(slug, `/book/${serviceId}/details`, query);
  const svc = biz ? await getBookableService(biz.id, serviceId) : null;
  if (!biz || !svc) notFound();

  const pickTime = `/${slug}/book/${svc.id}`;
  const staffParam = one(query.staff) ?? "any";
  const staffChoice = svc.team.some((s) => s.id === staffParam)
    ? staffParam
    : "any";
  const startParam = one(query.start);
  const start = startParam ? new Date(startParam) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return (
      <p className="text-ink-2">
        <Link href={pickTime} className="underline underline-offset-4">
          Choose a time
        </Link>{" "}
        to continue.
      </p>
    );
  }

  // Check the time is still free before asking for details.
  const staffId = staffChoice === "any" ? null : staffChoice;
  const { date } = instantToWallClock(start, biz.timezone);
  const week = await getAvailability({
    biz,
    svc,
    staffId,
    from: date,
    days: 7,
  });
  const slot = week[0]?.slots.find(
    (s) => s.start.getTime() === start.getTime(),
  );
  const end = new Date(start.getTime() + svc.durationMin * 60_000);
  const who =
    staffChoice === "any"
      ? "anyone available"
      : svc.team.find((s) => s.id === staffChoice)!.displayName;
  const alternativeHref = `/${slug}/book/${svc.id}/details?staff=${staffChoice}`;

  return (
    <>
      <header className="mb-6 border-b border-rule pb-5">
        <Link
          href={
            staffChoice === "any"
              ? pickTime
              : `${pickTime}?staff=${staffChoice}`
          }
          className="text-sm text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink"
        >
          <span aria-hidden>← </span>Change time
        </Link>
        <div className="mt-4">
          <BookingSteps step={3} deposit={svc.depositKobo > 0} />
        </div>
        <h1 className="mt-2 font-display text-display">Your details</h1>
      </header>

      <dl className="mb-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-md border border-rule bg-surface p-4 text-sm">
        <dt className="text-ink-2">What</dt>
        <dd className="break-words">{svc.name}</dd>
        <dt className="text-ink-2">When</dt>
        <dd className="tabular">
          {formatInstant(start, biz.timezone, "day-time")}–
          {formatInstant(end, biz.timezone)}
        </dd>
        <dt className="text-ink-2">With</dt>
        <dd>{who}</dd>
        <dt className="text-ink-2">Price</dt>
        <dd className="tabular">
          {svc.depositKobo ? (
            <>
              {formatNaira(svc.depositKobo)} deposit now
              {svc.priceKobo > svc.depositKobo
                ? `, ${formatNaira(svc.priceKobo - svc.depositKobo)} there`
                : ""}
            </>
          ) : (
            `${formatNaira(svc.priceKobo)}, paid there`
          )}
        </dd>
      </dl>

      {biz.isDemo && svc.depositKobo > 0 ? (
        <div className="mb-6 rounded-md border border-rule bg-surface p-4 text-sm">
          <p className="font-medium">This is a demo, so no real money moves.</p>
          <p className="mt-1 text-ink-2">
            On the payment page, use the test card{" "}
            <span className="tabular">4084 0840 8408 4081</span>, any future
            expiry date, CVV <span className="tabular">408</span>, PIN{" "}
            <span className="tabular">0000</span> and OTP{" "}
            <span className="tabular">123456</span>.
          </p>
        </div>
      ) : null}

      {slot ? (
        <DetailsForm
          // A different time is a fresh form, not the last one's result.
          key={start.toISOString()}
          action={createBooking.bind(null, slug)}
          hidden={{
            serviceId: svc.id,
            staff: staffChoice,
            start: start.toISOString(),
            // One key per visit to this page: a double-click or retry can't book twice.
            key: randomBytes(18).toString("base64url"),
          }}
          pickTimeHref={
            staffChoice === "any"
              ? pickTime
              : `${pickTime}?staff=${staffChoice}`
          }
          deposit={svc.depositKobo > 0}
        />
      ) : (
        <div role="alert" className="space-y-4">
          <p className="rounded-sm border border-held/40 bg-held-tint px-3 py-2 text-sm text-held">
            {formatInstant(start, biz.timezone)} isn&apos;t free any more.
            {nearestSlots(week, start).length
              ? " The nearest free times are below."
              : ""}
          </p>
          <ul className="flex flex-wrap gap-2">
            {nearestSlots(week, start).map((s) => (
              <li key={s.start.toISOString()}>
                <Link
                  href={`${alternativeHref}&start=${encodeURIComponent(s.start.toISOString())}`}
                  className="inline-flex h-11 items-center rounded-sm border border-rule bg-surface px-4 text-sm tabular hover:border-ink"
                >
                  {formatInstant(s.start, biz.timezone, "day-time")}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={pickTime}
            className={buttonVariants({ variant: "secondary" })}
          >
            See all times
          </Link>
        </div>
      )}
      <div className="mt-6">
        <TimeZoneNote zone={biz.timezone} />
      </div>
    </>
  );
}

export default function DetailsPage(props: Props) {
  return (
    <Suspense
      fallback={<div aria-hidden className="h-96 rounded-sm bg-rule-2" />}
    >
      <Details {...props} />
    </Suspense>
  );
}
