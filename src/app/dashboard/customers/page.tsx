import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatInstant } from "@/core/time";
import { getBusinessSummary } from "@/features/business/queries";
import { Pager } from "@/features/dashboard/components/filters";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { listCustomers } from "@/features/dashboard/queries";
import { hrefWith, one } from "@/features/dashboard/urls";
import { requireOwnerPage } from "@/server/authz";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { TBody, TD, TH, THead, TR, Table } from "@/ui/table";

export const metadata: Metadata = { title: "Customers" };

type Props = PageProps<"/dashboard/customers">;
const PAGE = 50;

async function Customers({ searchParams }: Pick<Props, "searchParams">) {
  const ctx = await requireOwnerPage();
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
      <form
        action="/dashboard/customers"
        role="search"
        className="mb-6 flex max-w-md gap-2"
      >
        <label htmlFor="customer-search" className="sr-only">
          Search by name, phone or email
        </label>
        <Input
          id="customer-search"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Name, phone or email"
          data-shortcut="search"
          aria-keyshortcuts="/"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {rows.length ? (
        <>
          <Table>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH>Phone</TH>
                <TH className="text-right">Visits</TH>
                <TH className="text-right">No-shows</TH>
                <TH className="text-right">Cancelled</TH>
                <TH>Last booked</TH>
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
                  <TD className="text-right tabular">{c.completed}</TD>
                  <TD className="text-right tabular">{c.noShows}</TD>
                  <TD className="text-right tabular">{c.cancelled}</TD>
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
