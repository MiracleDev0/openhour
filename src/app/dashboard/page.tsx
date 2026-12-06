import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { summarizeHours } from "@/core/hours";
import { formatNaira } from "@/core/money";
import {
  getBusinessSummary,
  getStaffForUser,
  getStaffHours,
  nextOnboardingStep,
} from "@/features/business/queries";
import { durationShort } from "@/features/business/components/duration";
import { todayIn, wallClockToInstant } from "@/core/time";
import { BookingList } from "@/features/booking/components/booking-list";
import { getUpcomingBookings } from "@/features/booking/queries";
import { baseURL } from "@/server/auth";
import { requireBusiness } from "@/server/authz";
import { buttonVariants } from "@/ui/button";
import { CopyButton } from "@/ui/copy-button";

export const metadata: Metadata = { title: "Today" };

async function Today() {
  const ctx = await requireBusiness();
  const [summary, pendingStep, me] = await Promise.all([
    getBusinessSummary(ctx.businessId),
    nextOnboardingStep(ctx.businessId),
    ctx.role === "staff" ? getStaffForUser(ctx.businessId, ctx.user.id) : null,
  ]);
  // Staff see their own hours; owners see when the business is open.
  const hours = me ? await getStaffHours(me.id) : summary.openingHours;
  const zone = summary.timezone;
  const day = todayIn(zone);
  const dayStart = wallClockToInstant(day, 0, zone);
  const dayEnd = wallClockToInstant(day, 1440, zone);
  const mine = me ? me.id : undefined;
  const [todays, later] = await Promise.all([
    getUpcomingBookings({
      businessId: ctx.businessId,
      from: dayStart,
      until: dayEnd,
      staffId: mine,
    }),
    getUpcomingBookings({
      businessId: ctx.businessId,
      from: dayEnd,
      staffId: mine,
      limit: 5,
    }),
  ]);
  const expected = todays.reduce((t, b) => t + b.priceKobo, 0);
  const link = new URL(`/${ctx.slug}`, baseURL).toString();
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: summary.timezone,
  }).format(new Date());

  return (
    <div className="max-w-4xl space-y-10">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-4">
        <h1 className="font-display text-display sm:text-display-lg">
          {today}
        </h1>
        <p className="text-sm text-ink-2 tabular">
          {todays.length} booked
          {expected ? ` · ${formatNaira(expected)} expected` : ""}
        </p>
      </header>

      {pendingStep && ctx.role === "owner" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-held/40 bg-held-tint px-4 py-3">
          <p className="text-sm text-held">
            Finish setting up so customers can book you.
          </p>
          <Link href={pendingStep} className={buttonVariants({ size: "sm" })}>
            Continue setup
          </Link>
        </div>
      ) : null}

      {todays.length ? (
        <section aria-labelledby="today-title">
          <h2 id="today-title" className="mb-3 text-xs font-medium text-ink-2">
            Today
          </h2>
          <BookingList bookings={todays} zone={zone} showStaff={!me} />
        </section>
      ) : (
        <section
          aria-labelledby="empty-title"
          className="rounded-md border border-rule bg-surface px-5 py-10 text-center sm:px-10"
        >
          <h2 id="empty-title" className="font-display text-xl">
            No bookings today.
          </h2>
          <p className="mt-2 text-sm text-ink-2">
            Share your link to get more.
          </p>
          <p className="mt-4 font-mono text-sm break-all text-ink">{link}</p>
          <div className="mt-4 flex justify-center">
            <CopyButton value={link} variant="primary" />
          </div>
        </section>
      )}

      {later.length ? (
        <section aria-labelledby="later-title">
          <h2 id="later-title" className="mb-3 text-xs font-medium text-ink-2">
            Coming up
          </h2>
          <BookingList bookings={later} zone={zone} showDay showStaff={!me} />
        </section>
      ) : null}

      <section
        aria-labelledby="setup-title"
        className="grid gap-8 md:grid-cols-2"
      >
        <h2 id="setup-title" className="sr-only">
          Your setup
        </h2>
        <div>
          <h3 className="text-xs font-medium text-ink-2">
            {me ? "Your hours" : "Opening hours"}
          </h3>
          <p className="mt-2 text-sm">{summarizeHours(hours)}</p>
          <p className="mt-1 text-xs text-ink-2">
            Times in {summary.timezone.replaceAll("_", " ")}
          </p>
        </div>
        <div>
          <h3 className="text-xs font-medium text-ink-2">Services</h3>
          {summary.services.length ? (
            <ul className="mt-2 divide-y divide-rule-2 rounded-md border border-rule bg-surface">
              {summary.services.map((s) => (
                <li
                  key={s.id}
                  className="flex items-baseline justify-between gap-4 px-4 py-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className="text-xs text-ink-2">
                      {durationShort(s.durationMin)}
                      {s.depositKobo
                        ? ` · ${formatNaira(s.depositKobo)} deposit`
                        : ""}
                    </span>
                  </span>
                  <span className="text-sm tabular">
                    {formatNaira(s.priceKobo)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-2">No services yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div aria-hidden className="max-w-4xl space-y-10">
      <div className="h-12 w-72 max-w-full rounded-sm bg-rule-2" />
      <div className="h-48 rounded-md bg-rule-2" />
    </div>
  );
}

export default function TodayPage() {
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <Today />
    </Suspense>
  );
}
