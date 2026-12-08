import { randomBytes } from "node:crypto";
import type { Metadata } from "next";
import { can } from "@/core/permissions";
import Link from "next/link";
import { Suspense } from "react";
import { formatNaira } from "@/core/money";
import {
  addDays,
  formatInstant,
  instantToWallClock,
  todayIn,
  type PlainDate,
} from "@/core/time";
import { durationShort } from "@/features/business/components/duration";
import {
  getBusinessSummary,
  getStaffForUser,
} from "@/features/business/queries";
import {
  getBookableService,
  getBookingBusiness,
} from "@/features/booking/queries";
import {
  DeskBookingForm,
  type DeskTimeGroup,
} from "@/features/dashboard/components/desk-booking-form";
import { FilterLinks } from "@/features/dashboard/components/filters";
import { PageHeader } from "@/features/dashboard/components/page-header";
import { deskAvailability } from "@/features/dashboard/desk";
import { hrefWith, one, plainDateParam } from "@/features/dashboard/urls";
import { LiveTimes } from "@/features/realtime/live-times";
import { requireBusiness } from "@/server/authz";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "New booking" };

type Props = PageProps<"/dashboard/new">;

const DAYS = 7;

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

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  const id = `step-${n}`;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="font-display text-xl">
        <span className="text-ink-2 tabular">{n}. </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

async function NewBooking({ searchParams }: Props) {
  const ctx = await requireBusiness();
  const query = await searchParams;
  const [summary, biz, me] = await Promise.all([
    getBusinessSummary(ctx.businessId),
    getBookingBusiness(ctx.slug),
    !can(ctx.role, "bookings.all")
      ? getStaffForUser(ctx.businessId, ctx.user.id)
      : Promise.resolve(null),
  ]);
  if (!biz) return null;
  const today = todayIn(biz.timezone);

  const serviceId = one(query.service);
  const svcRow = summary.services.find((s) => s.id === serviceId);
  const svc = svcRow ? await getBookableService(biz.id, svcRow.id) : null;
  // Staff add bookings for themselves; the owner chooses who.
  const team = !svc
    ? []
    : !can(ctx.role, "bookings.all")
      ? svc.team.filter((s) => s.id === me?.id)
      : svc.team;
  const staffParam = one(query.staff);
  const person =
    team.find((s) => s.id === staffParam) ??
    (team.length === 1 ? team[0] : undefined);

  const lastDay = addDays(today, biz.maxAdvanceDays);
  const dateParam = plainDateParam(one(query.date));
  const wanted =
    dateParam && dateParam >= today && dateParam <= lastDay ? dateParam : null;
  const current = {
    service: svc?.id,
    staff: person?.id,
    date: wanted ?? undefined,
  };
  const here = (changes: Record<string, string | undefined>) =>
    hrefWith("/dashboard/new", current, changes);

  return (
    <div className="max-w-3xl space-y-10">
      <PageHeader
        title="New booking"
        back={{ href: "/dashboard", label: "Today" }}
        description="For someone at the counter or on the phone. The same hours and clash rules apply as online, and there's no deposit: they pay you there."
      />

      <Step n={1} title="Service">
        {summary.services.length ? (
          <FilterLinks
            label="Service"
            options={summary.services.map((s) => ({
              key: s.id,
              label: `${s.name} · ${durationShort(s.durationMin)} · ${formatNaira(s.priceKobo)}`,
              href: here({ service: s.id, staff: undefined }),
              current: s.id === svc?.id,
            }))}
          />
        ) : (
          <p className="text-ink-2">
            Add a service first.{" "}
            <Link
              href="/dashboard/services/new"
              className="underline underline-offset-4"
            >
              Add a service
            </Link>
          </p>
        )}
      </Step>

      {svc ? (
        <Step n={2} title="With">
          {team.length === 0 ? (
            <p className="text-ink-2">
              {!can(ctx.role, "bookings.all")
                ? "You don't do this service. Ask the owner to add it to your services."
                : "No one does this service yet. Choose who does it in Staff and hours."}
            </p>
          ) : (
            <FilterLinks
              label="Who it's with"
              options={team.map((s) => ({
                key: s.id,
                label: s.displayName,
                href: here({ staff: s.id }),
                current: s.id === person?.id,
              }))}
            />
          )}
        </Step>
      ) : null}

      {svc && person ? (
        <DayAndTime
          biz={biz}
          svc={svc}
          staffId={person.id}
          today={today}
          lastDay={lastDay}
          wanted={wanted}
          here={here}
        />
      ) : null}
    </div>
  );
}

async function DayAndTime({
  biz,
  svc,
  staffId,
  today,
  lastDay,
  wanted,
  here,
}: {
  biz: NonNullable<Awaited<ReturnType<typeof getBookingBusiness>>>;
  svc: NonNullable<Awaited<ReturnType<typeof getBookableService>>>;
  staffId: string;
  today: PlainDate;
  lastDay: PlainDate;
  wanted: PlainDate | null;
  here: (changes: Record<string, string | undefined>) => string;
}) {
  // The strip starts at the week holding the chosen day.
  const stripStart = wanted
    ? addDays(today, Math.floor(daysBetween(today, wanted) / DAYS) * DAYS)
    : today;
  const days = await deskAvailability({
    biz,
    svc,
    staffId,
    from: stripStart,
    days: DAYS,
  });
  const selected =
    days.find((d) => d.date === wanted && d.slots.length) ??
    (wanted ? undefined : days.find((d) => d.slots.length));
  const later = addDays(stripStart, DAYS);
  const earlier = stripStart > today ? addDays(stripStart, -DAYS) : null;

  const groups: DeskTimeGroup[] = [];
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
      <LiveTimes businessId={biz.id} dates={days.map((d) => d.date)} />
      <Step n={3} title="Day">
        <div className="flex justify-end gap-1">
          {earlier ? (
            <Link
              href={here({ date: earlier })}
              className="inline-flex h-9 items-center rounded-sm px-2 text-sm text-ink-2 hover:text-ink"
            >
              <span aria-hidden>← </span>Earlier
            </Link>
          ) : null}
          {later <= lastDay ? (
            <Link
              href={here({ date: later })}
              className="inline-flex h-9 items-center rounded-sm px-2 text-sm text-ink-2 hover:text-ink"
            >
              Later<span aria-hidden> →</span>
            </Link>
          ) : null}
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
                    href={here({ date: d.date })}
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
      </Step>

      {selected ? (
        <Step n={4} title={`${dayLabel(selected.date).long}: time and who`}>
          <DeskBookingForm
            // A new day or person: a fresh form, and a fresh key.
            key={`${selected.date}-${staffId}`}
            hidden={{
              serviceId: svc.id,
              staffId,
              // One key per visit: a double-click can't book twice.
              key: randomBytes(18).toString("base64url"),
            }}
            groups={groups}
            emailNote="Add it and they'll get the confirmation, a reminder and a link to change or cancel. Leave it empty and no emails go out."
          />
        </Step>
      ) : (
        <p className="text-ink-2">
          {wanted
            ? "No free times that day. Choose another."
            : "No free times this week. Try later."}
        </p>
      )}
    </>
  );
}

function daysBetween(a: PlainDate, b: PlainDate) {
  return Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000,
  );
}

export default function NewBookingPage(props: Props) {
  return (
    <Suspense
      fallback={<div aria-hidden className="h-96 rounded-sm bg-rule-2" />}
    >
      <NewBooking {...props} />
    </Suspense>
  );
}
