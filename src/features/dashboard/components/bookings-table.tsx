import Link from "next/link";
import { formatNaira } from "@/core/money";
import { formatInstant } from "@/core/time";
import { StatusTag } from "@/ui/status";
import { TBody, TD, TH, THead, TR, Table } from "@/ui/table";
import type { BookingRow } from "../queries";

/** A person's name, or what kind of actor it was. */
const ACTORS: Record<string, string> = {
  customer: "The customer",
  owner: "Owner",
  staff: "Staff",
  system: "OpenHour",
};
const who = (by: string | null | undefined) => (by ? (ACTORS[by] ?? by) : "—");

/**
 * Bookings as a compact table, or a stacked list on phones where six columns
 * don't fit. Each customer name opens that booking's panel; cancelled ones
 * show who cancelled and why.
 */
export function BookingsTable({
  rows,
  zone,
  cancelledView,
  showStaff,
  hrefFor,
}: {
  rows: BookingRow[];
  zone: string;
  /** Show the reason and who cancelled, instead of status and price. */
  cancelledView: boolean;
  showStaff: boolean;
  hrefFor: (bookingId: string) => string;
}) {
  return (
    <>
      <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface text-sm sm:hidden">
        {rows.map((b) => (
          <li key={b.id} className="relative px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <Link
                href={hrefFor(b.id)}
                scroll={false}
                // The whole card opens the booking.
                className="font-medium break-words underline decoration-rule underline-offset-4 after:absolute after:inset-0"
              >
                {b.customerName}
              </Link>
              {cancelledView ? null : (
                <span className="shrink-0 tabular">
                  {formatNaira(b.priceKobo)}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-ink-2 tabular">
              {formatInstant(b.startsAt, zone, "day-time")}
            </p>
            <p className="text-ink-2">
              {b.serviceName}
              {showStaff ? ` · ${b.staffName}` : ""}
            </p>
            {cancelledView ? (
              <p className="mt-1">
                {who(b.cancelled?.by)}:{" "}
                {b.cancelled?.reason ?? (
                  <span className="text-ink-2">No reason given</span>
                )}
              </p>
            ) : (
              <div className="mt-1.5">
                <StatusTag status={b.status} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <Table>
          <THead>
            <tr>
              <TH>When</TH>
              <TH>Customer</TH>
              <TH>Service</TH>
              {showStaff ? <TH>With</TH> : null}
              {cancelledView ? (
                <>
                  <TH>Cancelled by</TH>
                  <TH>Reason</TH>
                </>
              ) : (
                <>
                  <TH>Status</TH>
                  <TH className="text-right">Price</TH>
                </>
              )}
            </tr>
          </THead>
          <TBody>
            {rows.map((b) => (
              <TR key={b.id}>
                <TD className="tabular">
                  {formatInstant(b.startsAt, zone, "day-time")}
                </TD>
                <TD>
                  <Link
                    href={hrefFor(b.id)}
                    scroll={false}
                    className="font-medium underline decoration-rule underline-offset-4 hover:decoration-ink"
                  >
                    {b.customerName}
                  </Link>
                </TD>
                <TD>{b.serviceName}</TD>
                {showStaff ? <TD>{b.staffName}</TD> : null}
                {cancelledView ? (
                  <>
                    <TD>{who(b.cancelled?.by)}</TD>
                    <TD className="max-w-80 truncate whitespace-normal">
                      {b.cancelled?.reason ?? (
                        <span className="text-ink-2">No reason given</span>
                      )}
                    </TD>
                  </>
                ) : (
                  <>
                    <TD>
                      <StatusTag status={b.status} />
                    </TD>
                    <TD className="text-right tabular">
                      {formatNaira(b.priceKobo)}
                    </TD>
                  </>
                )}
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </>
  );
}
