import Link from "next/link";
import { hourMarks, minutesOnDay } from "@/core/diary";
import type { TimeRange } from "@/core/hours";
import { formatNaira } from "@/core/money";
import { formatInstant, formatTime, type PlainDate } from "@/core/time";
import { cn } from "@/lib/cn";
import type { DayBooking } from "../queries";
import { NowLine } from "./now-line";

/** 36px for every half hour, like the dashboard's rows. */
const PX_PER_MINUTE = 1.2;

const edge: Record<string, string> = {
  confirmed: "border-l-ledger bg-ledger-tint",
  held: "border-l-held border-dashed bg-held-tint",
  completed: "border-l-ink-3 bg-rule-2 text-ink-2",
  no_show: "border-l-ink-3 border-dashed bg-surface text-ink-2",
};

const statusWord: Record<string, string> = {
  confirmed: "",
  held: "Held while they pay the deposit",
  completed: "Completed",
  no_show: "No-show",
};

/**
 * The day as a paper diary: a column per staff member, hairline hour rules,
 * and each booking as a block you can open. Scrolls sideways on its own when
 * there are more people than fit.
 */
export function DayDiary({
  day,
  zone,
  staff,
  bookings,
  range,
  selectedId,
  hrefFor,
}: {
  day: PlainDate;
  zone: string;
  staff: { id: string; name: string }[];
  bookings: DayBooking[];
  range: TimeRange;
  selectedId?: string;
  hrefFor: (bookingId: string) => string;
}) {
  const height = (range.end - range.start) * PX_PER_MINUTE;
  const marks = hourMarks(range);
  const columns = `3.5rem repeat(${staff.length}, minmax(9.5rem, 1fr))`;

  return (
    <div className="overflow-x-auto rounded-md border border-rule bg-surface">
      <div className="min-w-fit">
        {/* Who each column is. */}
        <div
          className="sticky top-0 z-20 grid border-b border-rule bg-surface"
          style={{ gridTemplateColumns: columns }}
        >
          <span />
          {staff.map((s) => (
            <span
              key={s.id}
              className="truncate border-l border-rule-2 px-3 py-2 text-sm font-medium"
            >
              {s.name}
            </span>
          ))}
        </div>

        <div className="relative grid" style={{ gridTemplateColumns: columns }}>
          {/* Hour labels, and hairlines across every column. */}
          <div aria-hidden className="relative" style={{ height }}>
            {marks.map((m) => (
              <span
                key={m}
                className="absolute right-2 -translate-y-1/2 text-xs text-ink-2 tabular"
                style={{ top: (m - range.start) * PX_PER_MINUTE }}
              >
                {m === range.start || m === range.end ? "" : formatTime(m)}
              </span>
            ))}
          </div>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 left-14"
          >
            {marks.map((m) => (
              <span
                key={m}
                className="absolute inset-x-0 border-t border-rule-2"
                style={{ top: (m - range.start) * PX_PER_MINUTE }}
              />
            ))}
            <NowLine
              day={day}
              zone={zone}
              rangeStart={range.start}
              rangeEnd={range.end}
              pxPerMinute={PX_PER_MINUTE}
            />
          </div>

          {staff.map((s) => (
            <section
              key={s.id}
              aria-label={s.name}
              className="relative border-l border-rule-2"
              style={{ height }}
            >
              <ul>
                {bookings
                  .filter((b) => b.staffId === s.id)
                  .map((b) => {
                    const at = minutesOnDay(b.startsAt, b.endsAt, day, zone);
                    const top =
                      (Math.max(at.start, range.start) - range.start) *
                      PX_PER_MINUTE;
                    const tall = Math.max(
                      (Math.min(at.end, range.end) -
                        Math.max(at.start, range.start)) *
                        PX_PER_MINUTE -
                        2,
                      20,
                    );
                    const time = `${formatInstant(b.startsAt, zone)}–${formatInstant(b.endsAt, zone)}`;
                    const note = statusWord[b.status];
                    return (
                      <li
                        key={b.id}
                        className="absolute inset-x-1"
                        style={{ top: top + 1, height: tall }}
                      >
                        <Link
                          href={hrefFor(b.id)}
                          scroll={false}
                          data-booking-id={b.id}
                          aria-current={
                            b.id === selectedId ? "true" : undefined
                          }
                          className={cn(
                            "flex h-full flex-col overflow-hidden rounded-sm border-l-4 px-2 py-1 text-left text-xs leading-4 transition-shadow duration-150 hover:shadow-float",
                            edge[b.status] ?? edge.confirmed,
                            b.id === selectedId && "ring-2 ring-ink",
                          )}
                        >
                          <span className="truncate font-medium text-ink">
                            {b.customerName}
                          </span>
                          <span className="truncate">
                            <span className="tabular">{time}</span> ·{" "}
                            {b.serviceName}
                          </span>
                          {note ? (
                            <span className="truncate text-ink-2">{note}</span>
                          ) : null}
                          <span className="sr-only">
                            , {formatNaira(b.priceKobo)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
