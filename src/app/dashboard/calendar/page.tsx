import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@/core/permissions";
import { Suspense } from "react";
import { diaryRange, minutesOnDay } from "@/core/diary";
import { WEEKDAYS } from "@/core/hours";
import { formatNaira } from "@/core/money";
import {
  addDays,
  instantToWallClock,
  todayIn,
  wallClockToInstant,
  weekdayOf,
} from "@/core/time";
import {
  getBusinessSummary,
  getStaffForUser,
  getStaffHours,
} from "@/features/business/queries";
import { BookingPanel } from "@/features/dashboard/components/booking-panel";
import { Diary } from "@/features/dashboard/components/day-diary";
import { FilterLinks } from "@/features/dashboard/components/filters";
import { PageSkeleton } from "@/features/dashboard/components/page-header";
import { getDayBookings } from "@/features/dashboard/queries";
import { hrefWith, one, plainDateParam } from "@/features/dashboard/urls";
import { LiveDashboard } from "@/features/realtime/live-dashboard";
import { requireBusiness } from "@/server/authz";
import { buttonVariants } from "@/ui/button";

export const metadata: Metadata = { title: "Calendar" };

type Props = PageProps<"/dashboard/calendar">;

const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(
    new Date(`${date}T12:00:00Z`),
  );

async function Week({ searchParams }: Pick<Props, "searchParams">) {
  const ctx = await requireBusiness();
  const query = await searchParams;
  const [summary, me] = await Promise.all([
    getBusinessSummary(ctx.businessId),
    !can(ctx.role, "bookings.all")
      ? getStaffForUser(ctx.businessId, ctx.user.id)
      : null,
  ]);
  const zone = summary.timezone;
  const today = todayIn(zone);

  // Staff see their own week; the owner picks whose.
  const team = !can(ctx.role, "bookings.all")
    ? me
      ? [{ id: me.id, displayName: me.displayName }]
      : []
    : summary.staff;
  const person = team.find((s) => s.id === one(query.staff)) ?? team[0] ?? null;

  const asked = plainDateParam(one(query.week)) ?? today;
  const monday = addDays(asked, 1 - weekdayOf(asked));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const thisMonday = addDays(today, 1 - weekdayOf(today));

  const current = {
    week: monday === thisMonday ? undefined : monday,
    staff: person && person.id !== team[0]?.id ? person.id : undefined,
  };
  const here = (changes: Record<string, string | undefined> = {}) =>
    hrefWith("/dashboard/calendar", current, changes);

  if (!person)
    return (
      <p className="text-sm text-ink-2">
        You aren&apos;t set up to take bookings yet. Ask the owner to add you to
        the team.
      </p>
    );

  const [bookings, hours] = await Promise.all([
    getDayBookings({
      businessId: ctx.businessId,
      from: wallClockToInstant(monday, 0, zone),
      until: wallClockToInstant(addDays(monday, 7), 0, zone),
      staffId: person.id,
    }),
    getStaffHours(person.id),
  ]);

  const onDay = (day: string) =>
    bookings.filter(
      (b) =>
        instantToWallClock(b.startsAt, zone).date <= day &&
        instantToWallClock(new Date(b.endsAt.getTime() - 1), zone).date >= day,
    );
  const range = diaryRange(
    WEEKDAYS.flatMap((d) => hours[d]),
    days.flatMap((d) =>
      onDay(d).map((b) => minutesOnDay(b.startsAt, b.endsAt, d, zone)),
    ),
  );
  const expected = bookings
    .filter((b) => b.status !== "no_show")
    .reduce((t, b) => t + b.priceKobo, 0);
  const sunday = days[6];
  const title =
    fmt(monday, { month: "long" }) === fmt(sunday, { month: "long" })
      ? `${fmt(monday, { day: "numeric" })}–${fmt(sunday, { day: "numeric", month: "long" })}`
      : `${fmt(monday, { day: "numeric", month: "short" })} – ${fmt(sunday, { day: "numeric", month: "short" })}`;

  return (
    <div className="max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule pb-4">
        <div>
          <h1 className="font-display text-display sm:text-display-lg">
            {title}
          </h1>
          <p className="mt-1 text-sm text-ink-2 tabular">
            {person.displayName} · {bookings.length} booked
            {expected ? ` · ${formatNaira(expected)} expected` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/dashboard/new?staff=${person.id}`}
            className={buttonVariants({ size: "sm" })}
            aria-keyshortcuts="N"
            data-shortcut="new"
          >
            New booking
          </Link>
          <nav aria-label="Weeks" className="flex items-center gap-1">
            <Link
              href={here({ week: addDays(monday, -7) })}
              data-shortcut="prev"
              aria-keyshortcuts="K"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              ← Previous<span className="sr-only"> week</span>
            </Link>
            {monday === thisMonday ? null : (
              <Link
                href={here({ week: undefined })}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                This week
              </Link>
            )}
            <Link
              href={here({ week: addDays(monday, 7) })}
              data-shortcut="next"
              aria-keyshortcuts="J"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Next<span className="sr-only"> week</span> →
            </Link>
          </nav>
        </div>
      </header>

      {team.length > 1 ? (
        <FilterLinks
          label="Whose week"
          options={team.map((s, i) => ({
            key: s.id,
            label: s.displayName,
            href: here({ staff: i === 0 ? undefined : s.id }),
            current: s.id === person.id,
          }))}
        />
      ) : null}

      <section aria-label="Week diary">
        <Diary
          zone={zone}
          columns={days.map((d) => ({
            key: d,
            label: fmt(d, { weekday: "short", day: "numeric" }),
            longLabel: fmt(d, {
              weekday: "long",
              day: "numeric",
              month: "long",
            }),
            day: d,
            highlight: d === today,
            bookings: onDay(d),
          }))}
          range={range}
          columnWidth="7.5rem"
          selectedId={one(query.booking)}
          hrefFor={(id) => here({ booking: id })}
        />
        <p className="mt-2 text-xs text-ink-2">
          Times in {zone.replaceAll("_", " ")}. J and K move between weeks.
        </p>
      </section>

      <LiveDashboard businessId={ctx.businessId} />
      <BookingPanel
        ctx={ctx}
        bookingId={one(query.booking)}
        staffId={
          !can(ctx.role, "bookings.all") ? (me?.id ?? "none") : undefined
        }
        zone={zone}
        closeHref={here()}
      />
    </div>
  );
}

export default function CalendarPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Week searchParams={searchParams} />
    </Suspense>
  );
}
