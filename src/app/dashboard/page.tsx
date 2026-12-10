import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@/core/permissions";
import { Suspense } from "react";
import { diaryRange, minutesOnDay } from "@/core/diary";
import { type Weekday } from "@/core/hours";
import { HoursList } from "@/features/business/components/hours-list";
import { formatNaira } from "@/core/money";
import {
  addDays,
  todayIn,
  wallClockToInstant,
  weekdayOf,
  type PlainDate,
} from "@/core/time";
import { BookingList } from "@/features/booking/components/booking-list";
import { getUpcomingBookings } from "@/features/booking/queries";
import {
  getBusinessSummary,
  getStaffForUser,
  getStaffHours,
  nextOnboardingStep,
} from "@/features/business/queries";
import { durationShort } from "@/features/business/components/duration";
import { BookingDetailView } from "@/features/dashboard/components/booking-detail";
import { BookingSheet } from "@/features/dashboard/components/booking-sheet";
import { Diary } from "@/features/dashboard/components/day-diary";
import { getBookingDetail, getDayBookings } from "@/features/dashboard/queries";
import { LiveDashboard } from "@/features/realtime/live-dashboard";
import { baseURL } from "@/server/auth";
import { requireBusiness } from "@/server/authz";
import { buttonVariants } from "@/ui/button";
import { CopyButton } from "@/ui/copy-button";

export const metadata: Metadata = { title: "Today" };

type Props = PageProps<"/dashboard">;

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

/** A real "YYYY-MM-DD", or null. */
function plainDate(value: string | undefined): PlainDate | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    return addDays(value, 0) === value ? value : null;
  } catch {
    return null;
  }
}

/** The day view's URL; today's has no date in it. */
function dayHref(day: PlainDate, today: PlainDate, booking?: string) {
  const q = new URLSearchParams();
  if (day !== today) q.set("day", day);
  if (booking) q.set("booking", booking);
  const s = q.toString();
  return s ? `/dashboard?${s}` : "/dashboard";
}

const heading = (day: PlainDate) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));

async function Day({ searchParams }: Pick<Props, "searchParams">) {
  const ctx = await requireBusiness();
  const query = await searchParams;
  const [summary, pendingStep, me] = await Promise.all([
    getBusinessSummary(ctx.businessId),
    ctx.role === "owner" ? nextOnboardingStep(ctx.businessId) : null,
    !can(ctx.role, "bookings.all")
      ? getStaffForUser(ctx.businessId, ctx.user.id)
      : null,
  ]);
  const zone = summary.timezone;
  const today = todayIn(zone);
  const day = plainDate(one(query.day)) ?? today;
  const isToday = day === today;
  const from = wallClockToInstant(day, 0, zone);
  const until = wallClockToInstant(day, 1440, zone);
  // Staff see only their own column; a staff login that isn't bookable sees none.
  const mine = !can(ctx.role, "bookings.all") ? (me?.id ?? "none") : undefined;

  const [bookings, later, hours, detail] = await Promise.all([
    mine === "none"
      ? []
      : getDayBookings({
          businessId: ctx.businessId,
          from,
          until,
          staffId: mine,
        }),
    isToday && mine !== "none"
      ? getUpcomingBookings({
          businessId: ctx.businessId,
          from: until,
          staffId: mine,
          limit: 5,
        })
      : [],
    me ? getStaffHours(me.id) : summary.openingHours,
    one(query.booking) && mine !== "none"
      ? getBookingDetail({
          businessId: ctx.businessId,
          bookingId: one(query.booking)!,
          staffId: mine,
        })
      : null,
  ]);

  const staff = me
    ? [{ id: me.id, name: me.displayName }]
    : summary.staff.map((s) => ({ id: s.id, name: s.displayName }));
  // Someone no longer on the team can still have bookings that day.
  for (const b of bookings)
    if (!staff.some((s) => s.id === b.staffId))
      staff.push({ id: b.staffId, name: b.staffName });

  const range = diaryRange(
    hours[weekdayOf(day) as Weekday],
    bookings.map((b) => minutesOnDay(b.startsAt, b.endsAt, day, zone)),
  );
  const held = bookings.filter((b) => b.status === "held").length;
  const expected = bookings
    .filter((b) => b.status !== "no_show")
    .reduce((t, b) => t + b.priceKobo, 0);
  const link = new URL(`/${ctx.slug}`, baseURL).toString();
  const closeHref = dayHref(day, today);
  const nav = {
    todayHref: dayHref(today, today),
    prevHref: dayHref(addDays(day, -1), today),
    nextHref: dayHref(addDays(day, 1), today),
  };

  return (
    <div className="max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule pb-4">
        <div>
          <h1 className="font-display text-display sm:text-display-lg">
            {heading(day)}
          </h1>
          <p className="mt-1 text-sm text-ink-2 tabular">
            {bookings.length - held} booked
            {held ? ` · ${held} held` : ""}
            {expected ? ` · ${formatNaira(expected)} expected` : ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
            <span>Your booking link</span>
            <span className="font-mono break-all text-ink">
              {link.replace(/^https?:\/\//, "")}
            </span>
            <CopyButton value={link} size="sm" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {day >= today ? (
            <Link
              href={
                day === today ? "/dashboard/new" : `/dashboard/new?date=${day}`
              }
              className={buttonVariants({ size: "sm" })}
              aria-keyshortcuts="N"
              data-shortcut="new"
            >
              New booking
            </Link>
          ) : null}
          <nav aria-label="Days" className="flex items-center gap-1">
            <Link
              href={nav.prevHref}
              scroll={false}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              aria-keyshortcuts="K"
              data-shortcut="prev"
            >
              ← Previous<span className="sr-only"> day</span>
            </Link>
            {isToday ? null : (
              <Link
                href={nav.todayHref}
                scroll={false}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                aria-keyshortcuts="T"
              >
                Today
              </Link>
            )}
            <Link
              href={nav.nextHref}
              scroll={false}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              aria-keyshortcuts="J"
              data-shortcut="next"
            >
              Next<span className="sr-only"> day</span> →
            </Link>
          </nav>
        </div>
      </header>

      {pendingStep ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-held/40 bg-held-tint px-4 py-3">
          <p className="text-sm text-held">
            Finish setting up so customers can book you.
          </p>
          <Link href={pendingStep} className={buttonVariants({ size: "sm" })}>
            Continue setup
          </Link>
        </div>
      ) : null}

      {!bookings.length && isToday ? (
        <section
          aria-labelledby="empty-title"
          className="rounded-md border border-rule bg-surface px-5 py-8 text-center sm:px-10"
        >
          <h2 id="empty-title" className="font-display text-xl">
            No bookings today.
          </h2>
          <p className="mt-2 text-sm text-ink-2">
            Share your booking link, above, to get more.
            {can(ctx.role, "business.settings") ? (
              <>
                {" "}
                There&apos;s a QR code to print in{" "}
                <Link
                  href="/dashboard/settings"
                  className="underline decoration-rule underline-offset-4 hover:decoration-ink"
                >
                  Settings
                </Link>
                .
              </>
            ) : null}
          </p>
        </section>
      ) : !bookings.length ? (
        <p className="text-sm text-ink-2">No bookings on this day.</p>
      ) : null}

      {staff.length ? (
        <section aria-label="Day diary">
          <Diary
            zone={zone}
            columns={staff.map((s) => ({
              key: s.id,
              label: s.name,
              day,
              bookings: bookings.filter((b) => b.staffId === s.id),
            }))}
            range={range}
            selectedId={detail?.id}
            hrefFor={(id) => dayHref(day, today, id)}
          />
          <p className="mt-2 text-xs text-ink-2">
            Times in {zone.replaceAll("_", " ")}.
            {/* Phones and most tablets have no keyboard to press it on. */}
            <span className="hidden lg:inline">
              {" "}
              Press ? for keyboard shortcuts.
            </span>
          </p>
        </section>
      ) : (
        <p className="text-sm text-ink-2">
          You aren&apos;t set up to take bookings yet. Ask the owner to add you
          to the team.
        </p>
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
        className="grid max-w-4xl gap-8 md:grid-cols-2"
      >
        <h2 id="setup-title" className="sr-only">
          Your setup
        </h2>
        <div>
          <h3 className="text-xs font-medium text-ink-2">
            {me ? "Your hours" : "Opening hours"}
          </h3>
          <HoursList hours={hours} className="mt-2" />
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

      <LiveDashboard businessId={ctx.businessId} />

      {detail ? (
        <BookingSheet closeHref={closeHref} title={detail.customerName}>
          <BookingDetailView
            b={detail}
            zone={zone}
            seesAll={can(ctx.role, "bookings.all")}
          />
        </BookingSheet>
      ) : null}
    </div>
  );
}

function DaySkeleton() {
  return (
    <div aria-hidden className="max-w-6xl space-y-8">
      <div className="h-12 w-72 max-w-full rounded-sm bg-rule-2" />
      <div className="h-96 rounded-md bg-rule-2" />
    </div>
  );
}

export default function TodayPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<DaySkeleton />}>
      <Day searchParams={searchParams} />
    </Suspense>
  );
}
