import { cn } from "@/lib/cn";
import { formatNaira } from "@/core/money";
import { formatInstant } from "@/core/time";
import type { UpcomingBooking } from "../queries";

/** A simple list of bookings; the full calendar comes later. */
export function BookingList({
  bookings,
  zone,
  showDay = false,
  showStaff = true,
}: {
  bookings: UpcomingBooking[];
  zone: string;
  showDay?: boolean;
  showStaff?: boolean;
}) {
  return (
    <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface">
      {bookings.map((b) => (
        <li
          key={b.id}
          className={cn(
            "grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-3 border-l-4 px-4 py-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto]",
            b.status === "held" ? "border-l-held" : "border-l-ledger",
          )}
        >
          <span className="text-sm tabular">
            {showDay ? (
              <span className="block text-xs text-ink-2">
                {formatInstant(b.startsAt, zone, "day-time").split(",")[0]}
              </span>
            ) : null}
            {formatInstant(b.startsAt, zone)}–{formatInstant(b.endsAt, zone)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{b.customerName}</span>
            <span className="block truncate text-xs text-ink-2">
              {b.serviceName}
              {showStaff ? ` · ${b.staffName}` : ""}
            </span>
            {b.status === "held" ? (
              <span className="block text-xs text-held">
                Held while they pay the deposit
              </span>
            ) : null}
          </span>
          <span className="text-sm tabular">{formatNaira(b.priceKobo)}</span>
        </li>
      ))}
    </ul>
  );
}
