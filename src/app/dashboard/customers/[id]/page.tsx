import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getBusinessSummary } from "@/features/business/queries";
import { BookingPanel } from "@/features/dashboard/components/booking-panel";
import { BookingsTable } from "@/features/dashboard/components/bookings-table";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { getCustomer, listBookings } from "@/features/dashboard/queries";
import { hrefWith, one } from "@/features/dashboard/urls";
import { requirePermissionPage } from "@/server/authz";

export const metadata: Metadata = { title: "Customer" };

type Props = PageProps<"/dashboard/customers/[id]">;

async function Customer({ params, searchParams }: Props) {
  const ctx = await requirePermissionPage("customers.view");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [person, summary] = await Promise.all([
    getCustomer(ctx.businessId, id),
    getBusinessSummary(ctx.businessId),
  ]);
  if (!person) notFound();
  const path = `/dashboard/customers/${person.id}`;
  const { rows } = await listBookings({
    businessId: ctx.businessId,
    view: "all",
    customerId: person.id,
    limit: 200,
  });
  const count = (status: string) =>
    rows.filter((b) => b.status === status).length;

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={person.name}
        back={{ href: "/dashboard/customers", label: "Customers" }}
        description={
          <>
            <a
              href={`tel:${person.phone.replace(/\s+/g, "")}`}
              className="underline decoration-rule underline-offset-4 hover:decoration-ink"
            >
              {person.phone}
            </a>
            {person.email ? (
              <>
                {" · "}
                <a
                  href={`mailto:${person.email}`}
                  className="underline decoration-rule underline-offset-4 hover:decoration-ink"
                >
                  {person.email}
                </a>
              </>
            ) : null}
          </>
        }
      />
      <p className="mb-4 text-sm text-ink-2 tabular">
        {count("completed")} visits · {count("no_show")} no-shows ·{" "}
        {count("cancelled")} cancelled
      </p>
      <BookingsTable
        rows={rows}
        zone={summary.timezone}
        cancelledView={false}
        showStaff={summary.staff.length > 1}
        hrefFor={(bookingId) => hrefWith(path, {}, { booking: bookingId })}
      />
      <BookingPanel
        ctx={ctx}
        bookingId={one(query.booking)}
        staffId={undefined}
        zone={summary.timezone}
        closeHref={path}
      />
    </div>
  );
}

export default function CustomerPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customer {...props} />
    </Suspense>
  );
}
