import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  addDays,
  formatInstant,
  instantToWallClock,
  todayIn,
} from "@/core/time";
import { moveMyBooking } from "@/features/booking/actions";
import {
  NewTimeForm,
  type TimeGroup,
} from "@/features/booking/components/manage-booking";
import { TimeZoneNote } from "@/features/booking/components/time-zone-note";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
  getBookingByToken,
} from "@/features/booking/queries";
import { LiveTimes } from "@/features/realtime/live-times";
import { cn } from "@/lib/cn";
import { buttonVariants } from "@/ui/button";
import { redirectIfMoved } from "@/features/business/moved";

export const metadata: Metadata = {
  title: "Change your time",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/[business]/booked/[token]/change">;

const DAYS = 7;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

const dayLabel = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(d);
  return {
    weekday: f({ weekday: "short" }),
    day: f({ day: "numeric" }),
    long: f({ weekday: "long", day: "numeric", month: "long" }),
  };
};

async function ChangeTime({ params, searchParams }: Props) {
  await connection();
  const [{ business: slug, token }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const b = await getBookingByToken(slug, token);
  if (!b) {
    await redirectIfMoved(slug, `/booked/${token}/change`, query);
    notFound();
  }
  const back = `/${slug}/booked/${token}`;
  const header = (
    <header className="mb-6 border-b border-rule pb-5">
      <Link
        href={back}
        className="mb-3 inline-flex h-8 items-center text-sm text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink"
      >
        <span aria-hidden>←&nbsp;</span>Your booking
      </Link>
      <h1 className="font-display text-display-lg">Pick a new time</h1>
      <p className="mt-2 text-ink-2">
        {b.serviceName} with {b.staffName}, now on{" "}
        <span className="text-ink">
          {formatInstant(b.startsAt, b.timezone, "long")} at{" "}
          {formatInstant(b.startsAt, b.timezone)}
        </span>
        .
      </p>
    </header>
  );

  const [biz, svc] = await Promise.all([
    getBookingBusiness(slug),
    getBookableService(b.businessId, b.serviceId),
  ]);
  const movable =
    b.status === "confirmed" &&
    b.terms.canReschedule &&
    biz &&
    svc?.team.some((s) => s.id === b.staffId);
  if (!movable || !biz || !svc)
    return (
      <>
        {header}
        <p className="text-ink-2">
          This booking can&apos;t be moved online
          {b.status === "confirmed" && !b.terms.canReschedule
            ? ` this close to the appointment`
            : ""}
          .{" "}
          {b.businessPhone
            ? `Call ${b.businessPhone}.`
            : `Contact ${b.businessName}.`}
        </p>
        <Link
          href={back}
          className={cn(buttonVariants({ variant: "secondary" }), "mt-6")}
        >
          Back to your booking
        </Link>
      </>
    );

  const today = todayIn(biz.timezone);
  const fromParam = one(query.from);
  const from =
    fromParam && DATE.test(fromParam) && fromParam >= today ? fromParam : today;
  const days = await getAvailability({
    biz,
    svc,
    staffId: b.staffId,
    from,
    days: DAYS,
    ignoreBookingId: b.id,
  });
  // Their current time isn't a new time.
  const current = b.startsAt.getTime();
  for (const d of days)
    d.slots = d.slots.filter((s) => s.start.getTime() !== current);
  const dateParam = one(query.date);
  const selected =
    days.find((d) => d.date === dateParam && d.slots.length) ??
    days.find((d) => d.slots.length);
  const lastDay = addDays(today, biz.maxAdvanceDays);
  const later = addDays(from, DAYS) <= lastDay ? addDays(from, DAYS) : null;
  const earlier = from > today ? addDays(from, -DAYS) : null;
  const href = (p: Record<string, string>) =>
    `${back}/change?${new URLSearchParams(p)}`;

  const groups: TimeGroup[] = [];
  for (const s of selected?.slots ?? []) {
    const m = instantToWallClock(s.start, biz.timezone).minutes;
    const label =
      m < 12 * 60 ? "Morning" : m < 17 * 60 ? "Afternoon" : "Evening";
    let g = groups.find((x) => x.label === label);
    if (!g) groups.push((g = { label, slots: [] }));
    g.slots.push({
      start: s.start.toISOString(),
      label: formatInstant(s.start, biz.timezone),
    });
  }

  return (
    <>
      {header}
      <LiveTimes businessId={biz.id} dates={days.map((d) => d.date)} />

      <section aria-labelledby="days-title" className="mb-8">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="days-title" className="text-xs font-medium text-ink-2">
            Day
          </h2>
          <div className="flex gap-1">
            {earlier ? (
              <Link
                href={href({ from: earlier })}
                className="inline-flex h-9 items-center rounded-sm px-2 text-sm text-ink-2 hover:text-ink"
              >
                <span aria-hidden>← </span>Earlier
              </Link>
            ) : null}
            {later ? (
              <Link
                href={href({ from: later })}
                className="inline-flex h-9 items-center rounded-sm px-2 text-sm text-ink-2 hover:text-ink"
              >
                Later<span aria-hidden> →</span>
              </Link>
            ) : null}
          </div>
        </div>
        <ul className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const label = dayLabel(d.date);
            const free = d.slots.length;
            const isCurrent = d.date === selected?.date;
            const name = `${label.long}: ${free ? `${free} time${free > 1 ? "s" : ""} free` : d.open ? "fully booked" : "closed"}`;
            const inner = (
              <>
                <span className="text-xs">{label.weekday}</span>
                <span className="text-base font-medium tabular">
                  {label.day}
                </span>
              </>
            );
            return (
              <li key={d.date}>
                {free ? (
                  <Link
                    href={href({ from, date: d.date })}
                    aria-label={name}
                    aria-current={isCurrent ? "date" : undefined}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center rounded-sm border px-1 py-2 transition-colors duration-150",
                      isCurrent
                        ? "border-ink bg-ink text-paper"
                        : "border-rule bg-surface hover:border-ink-3",
                    )}
                  >
                    {inner}
                  </Link>
                ) : (
                  <span
                    aria-label={name}
                    role="img"
                    className="flex min-h-14 flex-col items-center justify-center rounded-sm border border-dashed border-rule px-1 py-2 text-ink-2"
                  >
                    {inner}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="times-title" className="space-y-5">
        <h2 id="times-title" className="font-display text-xl">
          {selected ? dayLabel(selected.date).long : "No free times this week"}
        </h2>
        {selected ? (
          <NewTimeForm
            // A new day's times, a fresh form.
            key={selected.date}
            action={moveMyBooking.bind(null, slug, token)}
            groups={groups}
          />
        ) : later ? (
          <Link
            href={href({ from: later })}
            className="text-ink-2 underline decoration-rule underline-offset-4 hover:decoration-ink"
          >
            Try the next week
          </Link>
        ) : null}
        <TimeZoneNote zone={biz.timezone} />
        <Link href={back} className={buttonVariants({ variant: "ghost" })}>
          Keep my current time
        </Link>
      </section>
    </>
  );
}

export default function ChangeTimePage(props: Props) {
  return (
    <Suspense
      fallback={<div aria-hidden className="h-96 rounded-sm bg-rule-2" />}
    >
      <ChangeTime {...props} />
    </Suspense>
  );
}
