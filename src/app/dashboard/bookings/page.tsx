import type { Metadata } from "next";
import { Suspense } from "react";
import {
  getBusinessSummary,
  getStaffForUser,
} from "@/features/business/queries";
import { BookingPanel } from "@/features/dashboard/components/booking-panel";
import { BookingsTable } from "@/features/dashboard/components/bookings-table";
import { FilterLinks, Pager } from "@/features/dashboard/components/filters";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import {
  BOOKING_VIEWS,
  listBookings,
  type BookingView,
} from "@/features/dashboard/queries";
import { hrefWith, one } from "@/features/dashboard/urls";
import { LiveDashboard } from "@/features/realtime/live-dashboard";
import { requireBusiness } from "@/server/authz";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";

export const metadata: Metadata = { title: "Bookings" };

type Props = PageProps<"/dashboard/bookings">;

const VIEW_LABELS: Record<BookingView, string> = {
  upcoming: "Upcoming",
  past: "Past",
  cancelled: "Cancelled",
  all: "All",
};
const EMPTY: Record<BookingView, string> = {
  upcoming: "No upcoming bookings.",
  past: "No past bookings yet.",
  cancelled: "Nothing has been cancelled.",
  all: "No bookings yet.",
};
const PAGE = 50;

async function Bookings({ searchParams }: Pick<Props, "searchParams">) {
  const ctx = await requireBusiness();
  const query = await searchParams;
  const [summary, me] = await Promise.all([
    getBusinessSummary(ctx.businessId),
    ctx.role === "staff" ? getStaffForUser(ctx.businessId, ctx.user.id) : null,
  ]);
  const zone = summary.timezone;
  const isOwner = ctx.role === "owner";
  // Staff see only their own bookings.
  const mine = isOwner ? undefined : (me?.id ?? "none");

  const view = (BOOKING_VIEWS as readonly string[]).includes(
    one(query.view) ?? "",
  )
    ? (one(query.view) as BookingView)
    : "upcoming";
  const staffFilter =
    isOwner && summary.staff.some((s) => s.id === one(query.staff))
      ? one(query.staff)
      : undefined;
  const q = (one(query.q) ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.min(1000, Number(one(query.page)) || 1));

  const current = {
    view: view === "upcoming" ? undefined : view,
    staff: staffFilter,
    q: q || undefined,
    page: page > 1 ? String(page) : undefined,
  };
  const here = (changes: Record<string, string | undefined> = {}) =>
    hrefWith("/dashboard/bookings", current, changes);

  const { rows, more } =
    mine === "none"
      ? { rows: [], more: false }
      : await listBookings({
          businessId: ctx.businessId,
          view,
          staffId: mine ?? staffFilter,
          q: q || undefined,
          limit: PAGE,
          offset: (page - 1) * PAGE,
        });

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Bookings"
        description={
          isOwner
            ? "Everything booked with you, with who cancelled and why."
            : "Your bookings."
        }
      />

      <div className="mb-6 space-y-4">
        <form
          action="/dashboard/bookings"
          role="search"
          className="flex max-w-md gap-2"
        >
          {current.view ? (
            <input type="hidden" name="view" value={current.view} />
          ) : null}
          {staffFilter ? (
            <input type="hidden" name="staff" value={staffFilter} />
          ) : null}
          <label htmlFor="booking-search" className="sr-only">
            Search by name, phone or email
          </label>
          <Input
            id="booking-search"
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
        <FilterLinks
          label="Which bookings"
          options={BOOKING_VIEWS.map((v) => ({
            key: v,
            label: VIEW_LABELS[v],
            href: here({
              view: v === "upcoming" ? undefined : v,
              page: undefined,
            }),
            current: v === view,
          }))}
        />
        {isOwner && summary.staff.length > 1 ? (
          <FilterLinks
            label="With whom"
            options={[
              { id: "", displayName: "Everyone" },
              ...summary.staff,
            ].map((s) => ({
              key: s.id || "everyone",
              label: s.displayName,
              href: here({ staff: s.id || undefined, page: undefined }),
              current: (staffFilter ?? "") === s.id,
            }))}
          />
        ) : null}
      </div>

      {rows.length ? (
        <>
          <BookingsTable
            rows={rows}
            zone={zone}
            cancelledView={view === "cancelled"}
            showStaff={isOwner && summary.staff.length > 1}
            hrefFor={(id) => here({ booking: id })}
          />
          <Pager
            prevHref={page > 1 ? here({ page: String(page - 1) }) : null}
            nextHref={more ? here({ page: String(page + 1) }) : null}
          />
        </>
      ) : (
        <p className="rounded-md border border-rule bg-surface px-5 py-8 text-center text-sm text-ink-2">
          {q ? `No bookings match “${q}”.` : EMPTY[view]}
        </p>
      )}

      <LiveDashboard businessId={ctx.businessId} />
      <BookingPanel
        ctx={ctx}
        bookingId={one(query.booking)}
        staffId={mine}
        zone={zone}
        closeHref={here()}
      />
    </div>
  );
}

export default function BookingsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Bookings searchParams={searchParams} />
    </Suspense>
  );
}
