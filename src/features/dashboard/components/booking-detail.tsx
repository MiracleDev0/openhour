import Link from "next/link";
import { describeEvent } from "@/core/booking-history";
import { formatNaira } from "@/core/money";
import { formatInstant } from "@/core/time";
import type { BookingDetail } from "../queries";
import { CancelBooking, OutcomeControls } from "./booking-actions";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2">
      <dt className="text-xs text-ink-2">{term}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

function paymentLine(b: BookingDetail): string {
  const rest = b.priceKobo - b.depositKobo;
  if (!b.depositKobo) return `${formatNaira(b.priceKobo)}, paid there`;
  const d = b.deposit;
  const deposit = formatNaira(b.depositKobo);
  const there = rest > 0 ? `; ${formatNaira(rest)} there` : "";
  if (!d || d.status === "pending" || d.status === "failed")
    return `${deposit} deposit not paid yet${there}`;
  if (d.status === "refund_due") return `${deposit} deposit, refund on its way`;
  if (d.status === "refunded") return `${deposit} deposit, refunded`;
  return `${deposit} deposit paid${there}`;
}

/** Everything about one booking, for the side panel. */
export function BookingDetailView({
  b,
  zone,
  isOwner,
}: {
  b: BookingDetail;
  zone: string;
  isOwner: boolean;
}) {
  const cancellable =
    isOwner && (b.status === "held" || b.status === "confirmed");
  return (
    <div className="space-y-6">
      <OutcomeControls
        // A new status from the server resets the optimistic state.
        key={b.status}
        bookingId={b.id}
        status={b.status}
        canMark={b.started}
      />

      <dl className="divide-y divide-rule-2 border-y border-rule-2">
        <Row term="When">
          {formatInstant(b.startsAt, zone, "long")}
          <br />
          <span className="tabular">
            {formatInstant(b.startsAt, zone)}–{formatInstant(b.endsAt, zone)}
          </span>
        </Row>
        <Row term="What">
          {b.serviceName} with {b.staffName}
        </Row>
        <Row term="Price">{paymentLine(b)}</Row>
        <Row term="Phone">
          <a
            href={`tel:${b.customerPhone.replace(/\s+/g, "")}`}
            className="underline decoration-rule underline-offset-4 hover:decoration-ink"
          >
            {b.customerPhone}
          </a>
        </Row>
        {b.customerEmail ? (
          <Row term="Email">
            <a
              href={`mailto:${b.customerEmail}`}
              className="underline decoration-rule underline-offset-4 hover:decoration-ink"
            >
              {b.customerEmail}
            </a>
          </Row>
        ) : null}
        {b.notes ? <Row term="Notes">{b.notes}</Row> : null}
      </dl>

      {isOwner ? (
        <Link
          href={`/dashboard/customers/${b.customerId}`}
          className="inline-block text-sm underline decoration-rule underline-offset-4 hover:decoration-ink"
        >
          All of {b.customerName.split(" ")[0]}&apos;s bookings
        </Link>
      ) : null}

      {!b.started && b.status === "confirmed" ? (
        <p className="text-xs text-ink-2">
          You can mark it completed or a no-show once it has started.
        </p>
      ) : null}

      {cancellable ? (
        <CancelBooking
          bookingId={b.id}
          refundKobo={
            b.deposit?.status === "success" ? b.deposit.amountKobo : 0
          }
        />
      ) : null}

      <section aria-labelledby="history-title">
        <h3 id="history-title" className="mb-2 text-xs font-medium text-ink-2">
          History
        </h3>
        <ol className="space-y-2 border-l border-rule pl-4">
          {b.history.map((e) => (
            <li key={e.id} className="text-sm">
              <span className="block text-xs text-ink-2 tabular">
                {formatInstant(e.at, zone, "day-time")}
              </span>
              {describeEvent(e)}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
