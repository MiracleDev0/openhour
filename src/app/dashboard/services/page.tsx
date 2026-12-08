import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatNaira } from "@/core/money";
import { durationShort } from "@/features/business/components/duration";
import { listServices, listStaff } from "@/features/business/queries";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { requirePermissionPage } from "@/server/authz";
import { buttonVariants } from "@/ui/button";

export const metadata: Metadata = { title: "Services" };

async function Services() {
  const ctx = await requirePermissionPage("services.edit");
  const [services, team] = await Promise.all([
    listServices(ctx.businessId),
    listStaff(ctx.businessId),
  ]);
  const names = new Map(team.map((s) => [s.id, s.displayName]));

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Services"
        description="What customers can book, how long it takes and what it costs."
        action={
          <Link href="/dashboard/services/new" className={buttonVariants()}>
            Add a service
          </Link>
        }
      />
      {services.length ? (
        <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface">
          {services.map((s) => {
            const who = s.staffIds.map((id) => names.get(id)).filter(Boolean);
            return (
              <li key={s.id}>
                <Link
                  href={`/dashboard/services/${s.id}`}
                  className="flex items-start justify-between gap-4 px-4 py-3 transition-colors duration-150 hover:bg-paper"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium break-words">{s.name}</span>
                      {!s.active ? (
                        <span className="inline-flex h-5 items-center rounded-full border border-dashed border-ink-3 px-2 text-xs text-ink-2">
                          Hidden
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-2">
                      {durationShort(s.durationMin)}
                      {" · "}
                      {who.length ? who.join(", ") : "Nobody assigned"}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm tabular">
                    {formatNaira(s.priceKobo)}
                    {s.depositKobo ? (
                      <span className="block text-xs text-ink-2">
                        {formatNaira(s.depositKobo)} deposit
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-ink-2">No services yet. Add your first one.</p>
      )}
    </div>
  );
}

export default function ServicesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Services />
    </Suspense>
  );
}
