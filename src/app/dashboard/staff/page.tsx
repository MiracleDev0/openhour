import type { Metadata } from "next";
import Link from "next/link";
import { canManagePerson, ROLE_LABEL } from "@/core/permissions";
import { Suspense } from "react";
import { summarizeHours } from "@/core/hours";
import { hasEnded, isSuspendedAt, suspensionOf } from "@/core/suspension";
import { formatInstant } from "@/core/time";
import {
  getBusinessSettings,
  listServices,
  listStaff,
} from "@/features/business/queries";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { pendingInviteStaffIds } from "@/features/team/queries";
import { requirePermissionPage } from "@/server/authz";
import { buttonVariants } from "@/ui/button";

export const metadata: Metadata = { title: "Staff and hours" };

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

/** What just happened, from the redirect after removing or deleting someone. */
function doneNote(q: Record<string, string | string[] | undefined>) {
  const deleted = one(q.deleted);
  if (deleted) return `${deleted} was deleted.`;
  const removed = one(q.removed);
  if (!removed) return null;
  const n = (k: number) => (k === 1 ? "1 booking" : `${k} bookings`);
  const moved = Number(one(q.moved)) || 0;
  const cancelled = Number(one(q.cancelled)) || 0;
  return [
    `${removed} was removed from the team.`,
    moved ? `${n(moved)} moved to a colleague.` : "",
    cancelled ? `${n(cancelled)} cancelled, with an apology email.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function Staff({ searchParams }: PageProps<"/dashboard/staff">) {
  const ctx = await requirePermissionPage("team.manage");
  const done = doneNote(await searchParams);
  const [everyone, services, invited] = await Promise.all([
    listStaff(ctx.businessId, { includeFormer: true }),
    listServices(ctx.businessId),
    pendingInviteStaffIds(ctx.businessId),
  ]);
  const serviceNames = new Map(services.map((s) => [s.id, s.name]));
  const now = new Date();
  const team = everyone.filter((s) => !s.leftAt);
  const former = everyone.filter((s) => s.leftAt);
  const zone = (await getBusinessSettings(ctx.businessId))?.timezone;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Staff and hours"
        description="Who customers can book, when each person works, and their days off."
        action={
          <Link href="/dashboard/staff/new" className={buttonVariants()}>
            Add a staff member
          </Link>
        }
      />
      {done ? (
        <p
          role="status"
          className="mb-6 rounded-sm border border-ledger/30 bg-ledger-tint px-3 py-2 text-sm"
        >
          {done}
        </p>
      ) : null}
      <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface">
        {team.map((s) => {
          const offers = s.serviceIds
            .map((id) => serviceNames.get(id))
            .filter(Boolean);
          // A manager sees the whole team but can open only who they manage.
          const opens = canManagePerson(
            { role: ctx.role, userId: ctx.user.id },
            s,
          );
          const suspension = suspensionOf(s);
          const suspended = isSuspendedAt(suspension, now);
          const suspensionAhead =
            !!suspension && !suspended && !hasEnded(suspension, now);
          const content = (
            <>
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium break-words">{s.displayName}</span>
                {s.userId === ctx.user.id ? (
                  <span className="text-xs text-ink-2">(you)</span>
                ) : null}
                {s.role === "owner" || s.role === "manager" ? (
                  <span className="inline-flex h-5 items-center rounded-full border border-ink-3 px-2 text-xs text-ink">
                    {ROLE_LABEL[s.role]}
                  </span>
                ) : null}
                {s.userId && s.userId !== ctx.user.id ? (
                  <span className="inline-flex h-5 items-center rounded-full border border-rule px-2 text-xs text-ink-2">
                    Signs in
                  </span>
                ) : invited.has(s.id) ? (
                  <span className="inline-flex h-5 items-center rounded-full border border-dashed border-held/50 bg-held-tint px-2 text-xs text-held">
                    Invite waiting
                  </span>
                ) : null}
                {suspended || suspensionAhead ? (
                  <span className="inline-flex h-5 items-center rounded-full border border-clay/40 bg-clay-tint px-2 text-xs text-clay">
                    {suspended ? "Suspended" : "Suspension planned"}
                  </span>
                ) : null}
                {!s.active ? (
                  <span className="inline-flex h-5 items-center rounded-full border border-dashed border-ink-3 px-2 text-xs text-ink-2">
                    Not taking bookings
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-xs text-ink-2">
                {summarizeHours(s.hours)}
              </span>
              <span className="mt-0.5 block text-xs text-ink-2">
                {offers.length ? offers.join(", ") : "No services yet"}
                {s.upcomingTimeOff
                  ? ` · ${s.upcomingTimeOff} time off booked`
                  : ""}
              </span>
            </>
          );
          return (
            <li key={s.id}>
              {opens ? (
                <Link
                  href={`/dashboard/staff/${s.id}`}
                  className="block px-4 py-3 transition-colors duration-150 hover:bg-paper"
                >
                  {content}
                </Link>
              ) : (
                <div className="px-4 py-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>

      {former.length ? (
        <section aria-labelledby="former-title" className="mt-10">
          <h2 id="former-title" className="font-display text-xl">
            Former staff
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Kept so past bookings still show who did them.
          </p>
          <ul className="mt-4 divide-y divide-rule-2 rounded-md border border-rule bg-surface">
            {former.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3"
              >
                <span className="break-words text-ink-2">{s.displayName}</span>
                {zone ? (
                  <span className="text-xs text-ink-2">
                    Left {formatInstant(s.leftAt!, zone, "long")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function StaffPage(props: PageProps<"/dashboard/staff">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Staff {...props} />
    </Suspense>
  );
}
