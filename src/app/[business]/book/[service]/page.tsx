import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import type { DayAvailability, Slot } from "@/core/availability";
import { formatNaira } from "@/core/money";
import {
  addDays,
  formatInstant,
  instantToWallClock,
  todayIn,
} from "@/core/time";
import { durationShort } from "@/features/business/components/duration";
import { BookingSteps } from "@/features/booking/components/booking-steps";
import { TimeZoneNote } from "@/features/booking/components/time-zone-note";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
} from "@/features/booking/queries";
import { LiveTimes } from "@/features/realtime/live-times";
import { cn } from "@/lib/cn";
import { redirectIfMoved } from "@/features/business/moved";
import { LinkPending } from "@/ui/link-pending";

export const metadata: Metadata = {
  title: "Pick a time",
  robots: { index: false },
};

type Props = PageProps<"/[business]/book/[service]">;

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
    month: f({ month: "short" }),
    long: f({ weekday: "long", day: "numeric", month: "long" }),
  };
};

/** Morning, afternoon and evening, by the business's clock. */
function groupSlots(slots: Slot[], zone: string) {
  const groups: { label: string; slots: Slot[] }[] = [
    { label: "Morning", slots: [] },
    { label: "Afternoon", slots: [] },
    { label: "Evening", slots: [] },
  ];
  for (const s of slots) {
    const m = instantToWallClock(s.start, zone).minutes;
    groups[m < 12 * 60 ? 0 : m < 17 * 60 ? 1 : 2].slots.push(s);
  }
  return groups.filter((g) => g.slots.length);
}

async function PickTime({ params, searchParams }: Props) {
  await connection();
  const [{ business: slug, service: serviceId }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const biz = await getBookingBusiness(slug);
  if (!biz) await redirectIfMoved(slug, `/book/${serviceId}`, query);
  const svc = biz ? await getBookableService(biz.id, serviceId) : null;
  if (!biz || !svc) notFound();

  const back = `/${slug}`;
  const base = `/${slug}/book/${svc.id}`;
  const today = todayIn(biz.timezone);
  const lastDay = addDays(today, biz.maxAdvanceDays);

  const staffParam = one(query.staff);
  const staffChoice =
    staffParam && svc.team.some((s) => s.id === staffParam)
      ? staffParam
      : "any";
  const fromParam = one(query.from);
  const from =
    fromParam &&
    DATE.test(fromParam) &&
    fromParam > today &&
    fromParam <= lastDay
      ? fromParam
      : today;

  const href = (over: { staff?: string; from?: string; date?: string }) => {
    const p = new URLSearchParams();
    const staff = over.staff ?? staffChoice;
    if (staff !== "any") p.set("staff", staff);
    const f = over.from ?? from;
    if (f !== today) p.set("from", f);
    if (over.date) p.set("date", over.date);
    const q = p.toString();
    return q ? `${base}?${q}` : base;
  };

  const header = (
    <header className="mb-6 border-b border-rule pb-5">
      <Link
        href={back}
        className="text-sm text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink"
      >
        <span aria-hidden>← </span>
        {biz.name}
      </Link>
      <div className="mt-4">
        <BookingSteps step={2} deposit={svc.depositKobo > 0} />
      </div>
      <h1 className="mt-2 font-display text-display break-words">{svc.name}</h1>
      <p className="mt-1 text-sm text-ink-2 tabular">
        {durationShort(svc.durationMin)} · {formatNaira(svc.priceKobo)}
        {svc.depositKobo ? ` · ${formatNaira(svc.depositKobo)} deposit` : ""}
      </p>
    </header>
  );

  if (!svc.team.length) {
    return (
      <>
        {header}
        <p className="text-ink-2">
          Nobody is taking bookings for {svc.name} right now. Contact {biz.name}
          {biz.phone ? ` on ${biz.phone}` : ""}.
        </p>
      </>
    );
  }

  const days = await getAvailability({
    biz,
    svc,
    staffId: staffChoice === "any" ? null : staffChoice,
    from,
    days: DAYS,
  });
  const dateParam = one(query.date);
  const selected: DayAvailability | undefined =
    days.find((d) => d.date === dateParam && d.slots.length) ??
    days.find((d) => d.slots.length);
  const prevFrom = from > today ? addDays(from, -DAYS) : null;
  const nextFrom = addDays(from, DAYS) <= lastDay ? addDays(from, DAYS) : null;
  const staffName = (id: string) =>
    svc.team.find((s) => s.id === id)?.displayName ?? "";

  return (
    <>
      {header}
      <LiveTimes businessId={biz.id} dates={days.map((d) => d.date)} />

      {svc.team.length > 1 ? (
        <nav aria-label="Who with" className="mb-6">
          <h2 className="mb-2 text-xs font-medium text-ink-2">Who with</h2>
          <ul className="flex flex-wrap gap-2">
            {[{ id: "any", displayName: "Anyone" }, ...svc.team].map((s) => {
              const current = s.id === staffChoice;
              return (
                <li key={s.id}>
                  <Link
                    href={href({ staff: s.id })}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "inline-flex h-11 items-center rounded-full border px-4 text-sm transition-colors duration-150 sm:h-9",
                      current
                        ? "border-ink bg-ink text-paper"
                        : "border-rule bg-surface hover:border-ink-3",
                    )}
                  >
                    {s.displayName}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <section aria-labelledby="days-title" className="mb-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="days-title" className="text-xs font-medium text-ink-2">
            Day
          </h2>
          <div className="flex gap-1">
            {prevFrom ? (
              <Link
                href={href({ from: prevFrom })}
                className="inline-flex h-9 items-center rounded-sm px-2 text-sm text-ink-2 hover:text-ink"
              >
                <span aria-hidden>← </span>Earlier
              </Link>
            ) : null}
            {nextFrom ? (
              <Link
                href={href({ from: nextFrom })}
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
            const current = d.date === selected?.date;
            const inner = (
              <>
                <span className="text-xs">{label.weekday}</span>
                <span className="text-base font-medium tabular">
                  {label.day}
                </span>
                <span
                  aria-hidden
                  className="mt-1 h-1 w-full overflow-hidden rounded-full bg-rule-2"
                >
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      current ? "bg-paper" : "bg-ink-3",
                    )}
                    style={{
                      width: `${Math.round((d.open ? (free ? d.load : 1) : 0) * 100)}%`,
                    }}
                  />
                </span>
              </>
            );
            const name = `${label.long}: ${free ? `${free} time${free > 1 ? "s" : ""} free` : d.open ? "fully booked" : "closed"}`;
            return (
              <li key={d.date}>
                {free ? (
                  <Link
                    href={href({ date: d.date })}
                    aria-label={name}
                    aria-current={current ? "date" : undefined}
                    className={cn(
                      "flex min-h-16 flex-col items-center justify-center rounded-sm border px-1 py-2 transition-colors duration-150",
                      current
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
                    className="flex min-h-16 flex-col items-center justify-center rounded-sm border border-dashed border-rule px-1 py-2 text-ink-2"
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
          groupSlots(selected.slots, biz.timezone).map((g) => (
            <div key={g.label}>
              <h3 className="mb-2 text-xs font-medium text-ink-2">{g.label}</h3>
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {g.slots.map((s) => {
                  const time = formatInstant(s.start, biz.timezone);
                  const p = new URLSearchParams({
                    staff: staffChoice,
                    start: s.start.toISOString(),
                  });
                  return (
                    <li key={s.start.toISOString()}>
                      <Link
                        href={`${base}/details?${p}`}
                        aria-label={`${time}${staffChoice === "any" ? "" : ` with ${staffName(staffChoice)}`}`}
                        className="flex h-11 items-center justify-center gap-2 rounded-sm border border-rule bg-surface text-base tabular transition-colors duration-150 hover:border-ink sm:h-10 sm:text-sm"
                      >
                        <LinkPending />
                        {time}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        ) : (
          <p className="text-ink-2">
            {nextFrom ? (
              <Link
                href={href({ from: nextFrom })}
                className="underline decoration-rule underline-offset-4 hover:decoration-ink"
              >
                Try the next week
              </Link>
            ) : (
              `Contact ${biz.name} to ask about other times.`
            )}
          </p>
        )}
        <TimeZoneNote zone={biz.timezone} />
      </section>
    </>
  );
}

function PickTimeSkeleton() {
  return (
    <div aria-hidden className="space-y-6">
      <div className="h-24 rounded-sm bg-rule-2" />
      <div className="h-16 rounded-sm bg-rule-2" />
      <div className="h-48 rounded-sm bg-rule-2" />
    </div>
  );
}

export default function PickTimePage(props: Props) {
  return (
    <Suspense fallback={<PickTimeSkeleton />}>
      <PickTime {...props} />
    </Suspense>
  );
}
