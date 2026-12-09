import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatInstant } from "@/core/time";
import { getBusinessSummary } from "@/features/business/queries";
import { Pager } from "@/features/dashboard/components/filters";
import { SearchBox } from "@/features/dashboard/components/search-box";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { listCustomers } from "@/features/dashboard/queries";
import { hrefWith, one } from "@/features/dashboard/urls";
import { requirePermissionPage } from "@/server/authz";
import { TBody, TD, TH, THead, TR, Table } from "@/ui/table";

export const metadata: Metadata = { title: "Customers" };

type Props = PageProps<"/dashboard/customers">;
const PAGE = 50;

async function Customers({ searchParams }: Pick<Props, "searchParams">) {
  const ctx = await requirePermissionPage("customers.view");
  const query = await searchParams;
  const summary = await getBusinessSummary(ctx.businessId);
  const q = (one(query.q) ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.min(1000, Number(one(query.page)) || 1));
  const current = { q: q || undefined };
  const here = (changes: Record<string, string | undefined> = {}) =>
    hrefWith("/dashboard/customers", current, changes);

  const { rows, more } = await listCustomers({
    businessId: ctx.businessId,
    q: q || undefined,
    limit: PAGE,
    offset: (page - 1) * PAGE,
  });

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Customers"
        description="Everyone who has booked with you, and how it's gone."
      />
      <SearchBox
        id="customer-search"
        action="/dashboard/customers"
        query={q}
        clearHref="/dashboard/customers"
        className="mb-6 flex max-w-md gap-2"
      />

      {rows.length ? (
        <>
          {/* Phones: a stacked list, as six columns don't fit. */}
          <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface text-sm sm:hidden">
            {rows.map((c) => (
              <li key={c.id} className="relative px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <Link
                    href={`/dashboard/customers/${c.id}`}
                    className="font-medium break-words underline decoration-rule underline-offset-4 after:absolute after:inset-0"
                  >
                    {c.name}
                  </Link>
                  {c.upcoming ? (
                    <span className="shrink-0 text-xs text-ledger">
                      {c.upcoming} upcoming
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-ink-2 tabular">{c.phone}</p>
                <p className="text-ink-2 tabular">
                  <span data-col="visits">{c.completed}</span>{" "}
                  {c.completed === 1 ? "visit" : "visits"} ·{" "}
                  <span data-col="no-shows">{c.noShows}</span>{" "}
                  {c.noShows === 1 ? "no-show" : "no-shows"} ·{" "}
                  <span data-col="cancelled">{c.cancelled}</span> cancelled
                </p>
                {c.lastBooked ? (
                  <p className="text-ink-2 tabular">
                    Latest booking{" "}
                    {
                      formatInstant(
                        c.lastBooked,
                        summary.timezone,
                        "day-time",
                      ).split(",")[0]
                    }
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="hidden sm:block">
            <Table>
              <THead>
                <tr>
                  <TH>Name</TH>
                  <TH>Phone</TH>
                  <TH className="text-right">Visits</TH>
                  <TH className="text-right">No-shows</TH>
                  <TH className="text-right">Cancelled</TH>
                  <TH>Latest booking</TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((c) => (
                  <TR key={c.id}>
                    <TD>
                      <Link
                        href={`/dashboard/customers/${c.id}`}
                        className="font-medium underline decoration-rule underline-offset-4 hover:decoration-ink"
                      >
                        {c.name}
                      </Link>
                      {c.upcoming ? (
                        <span className="ml-2 text-xs text-ledger">
                          {c.upcoming} upcoming
                        </span>
                      ) : null}
                    </TD>
                    <TD className="tabular">{c.phone}</TD>
                    <TD data-col="visits" className="text-right tabular">
                      {c.completed}
                    </TD>
                    <TD data-col="no-shows" className="text-right tabular">
                      {c.noShows}
                    </TD>
                    <TD data-col="cancelled" className="text-right tabular">
                      {c.cancelled}
                    </TD>
                    <TD className="tabular">
                      {c.lastBooked
                        ? formatInstant(
                            c.lastBooked,
                            summary.timezone,
                            "day-time",
                          ).split(",")[0]
                        : "—"}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
          <Pager
            prevHref={page > 1 ? here({ page: String(page - 1) }) : null}
            nextHref={more ? here({ page: String(page + 1) }) : null}
          />
        </>
      ) : (
        <p className="rounded-md border border-rule bg-surface px-5 py-8 text-center text-sm text-ink-2">
          {q
            ? `No customers match “${q}”.`
            : "No customers yet. They appear here after their first booking."}
        </p>
      )}
    </div>
  );
}

export default function CustomersPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers searchParams={searchParams} />
    </Suspense>
  );
}
