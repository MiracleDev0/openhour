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

export type DiaryColumn = {
  key: string;
  /** Shown at the top, and the column's name for screen readers. */
  label: string;
  /** Read out instead of the label, when the label is abbreviated. */
  longLabel?: string;
  day: PlainDate;
  bookings: DayBooking[];
  /** Today's column on the week view. */
  highlight?: boolean;
};

/**
 * Days as a paper diary: hairline hour rules, a column per staff member (day
 * view) or per day (week view), and each booking as a block you can open.
 * Scrolls sideways on its own when the columns don't fit.
 */
export function Diary({
  zone,
  columns,
  range,
  selectedId,
  hrefFor,
  showStaff = false,
  columnWidth = "9.5rem",
}: {
  zone: string;
  columns: DiaryColumn[];
  range: TimeRange;
  selectedId?: string;
  hrefFor: (bookingId: string) => string;
  /** On the week view, say who each booking is with. */
  showStaff?: boolean;
  /** The narrowest a column gets before the diary scrolls sideways. */
  columnWidth?: string;
}) {
  const height = (range.end - range.start) * PX_PER_MINUTE;
  const marks = hourMarks(range);
  const template = `3.5rem repeat(${columns.length}, minmax(${columnWidth}, 1fr))`;

  return (
    <div className="overflow-x-auto rounded-md border border-rule bg-surface">
      <div className="min-w-fit">
        <div
          aria-hidden
          className="grid border-b border-rule"
          style={{ gridTemplateColumns: template }}
        >
          <span />
          {columns.map((c) => (
            <span
              key={c.key}
              className={cn(
                "truncate border-l border-rule-2 px-3 py-2 text-sm font-medium",
                c.highlight && "text-ledger",
              )}
            >
              {c.label}
            </span>
          ))}
        </div>

        <div
          className="relative grid"
          style={{ gridTemplateColumns: template }}
        >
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
          </div>

          {columns.map((c) => (
            <section
              key={c.key}
              aria-label={c.longLabel ?? c.label}
              className="relative border-l border-rule-2"
              style={{ height }}
            >
              <NowLine
                day={c.day}
                zone={zone}
                rangeStart={range.start}
                rangeEnd={range.end}
                pxPerMinute={PX_PER_MINUTE}
              />
              <ul>
                {c.bookings.map((b) => {
                  const at = minutesOnDay(b.startsAt, b.endsAt, c.day, zone);
                  const from = Math.max(at.start, range.start);
                  const to = Math.min(at.end, range.end);
                  const top = (from - range.start) * PX_PER_MINUTE;
                  const tall = Math.max((to - from) * PX_PER_MINUTE - 2, 20);
                  const time = `${formatInstant(b.startsAt, zone)}–${formatInstant(b.endsAt, zone)}`;
                  const note = statusWord[b.status];
                  // Each line needs about 16px: short bookings drop lines
                  // rather than squeezing them; the panel has everything.
                  const lines = tall >= 54 ? 3 : tall >= 38 ? 2 : 1;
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
                        aria-current={b.id === selectedId ? "true" : undefined}
                        className={cn(
                          "flex h-full flex-col overflow-hidden rounded-sm border-l-4 px-2 py-1 text-left text-xs leading-4 transition-shadow duration-150 hover:shadow-float",
                          edge[b.status] ?? edge.confirmed,
                          b.id === selectedId && "ring-2 ring-ink",
                        )}
                      >
                        <span className="shrink-0 truncate font-medium text-ink">
                          {b.customerName}
                          {lines === 1 ? (
                            <span className="font-normal text-ink-2">
                              {" "}
                              · <span className="tabular">{time}</span>
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 truncate",
                            lines === 1 && "sr-only",
                          )}
                        >
                          {lines === 1 ? (
                            ", "
                          ) : (
                            <>
                              <span className="tabular">{time}</span> ·{" "}
                            </>
                          )}
                          {b.serviceName}
                          {showStaff ? ` · ${b.staffName}` : ""}
                        </span>
                        {note ? (
                          <span
                            className={cn(
                              "shrink-0 truncate text-ink-2",
                              lines < 3 && "sr-only",
                            )}
                          >
                            {lines < 3 ? ", " : null}
                            {note}
                          </span>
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
