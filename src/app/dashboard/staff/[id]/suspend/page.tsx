import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { canSuspend } from "@/core/permissions";
import { checkSuspensionDates } from "@/core/suspension";
import { todayIn, wholeDaysToPeriod } from "@/core/time";
import {
  getBusinessSettings,
  getStaffMember,
  getTeamMember,
} from "@/features/business/queries";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import {
  CoverPlan,
  SuspendDatesForm,
} from "@/features/team/components/suspend";
import { planCover } from "@/features/team/cover";
import { suspendStaff } from "@/features/team/suspend-actions";
import { requirePermissionPage } from "@/server/authz";
import { SubmitButton } from "@/ui/submit-button";
import { Field, Input } from "@/ui/input";

export const metadata: Metadata = { title: "Suspend" };

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

async function Review({
  params,
  searchParams,
}: PageProps<"/dashboard/staff/[id]/suspend">) {
  const ctx = await requirePermissionPage("team.manage");
  const { id } = await params;
  const query = await searchParams;
  const values = { from: one(query.from), until: one(query.until) };
  const [person, member, settings] = await Promise.all([
    getStaffMember(ctx.businessId, id),
    getTeamMember(ctx.businessId, id),
    getBusinessSettings(ctx.businessId),
  ]);
  if (!person || !member || !settings) notFound();
  if (!canSuspend({ role: ctx.role, userId: ctx.user.id }, member))
    redirect(`/dashboard/staff/${id}`);
  const zone = settings.timezone;
  const today = todayIn(zone);
  const back = { href: `/dashboard/staff/${id}`, label: person.displayName };
  const title = `Suspend ${person.displayName}`;

  const dates = checkSuspensionDates(values, today);
  if (!dates.ok)
    return (
      <>
        <PageHeader title={title} back={back} />
        <SuspendDatesForm
          staffId={id}
          today={today}
          values={values}
          errors={dates.errors}
        />
      </>
    );

  const from = wholeDaysToPeriod(dates.from, dates.from, zone).start;
  const until = dates.until
    ? wholeDaysToPeriod(dates.from, dates.until, zone).end
    : null;
  const plan = await planCover({
    slug: ctx.slug,
    staffId: id,
    from,
    until,
  });

  return (
    <>
      <PageHeader
        title={title}
        description={`They can't be booked or sign in while suspended. Check what happens to their bookings, then confirm.`}
        back={back}
      />
      <section aria-labelledby="bookings-title" className="space-y-4">
        <h2 id="bookings-title" className="font-display text-xl">
          Their bookings
        </h2>
        <CoverPlan plan={plan} name={person.displayName} zone={zone} />
      </section>

      <form action={suspendStaff} className="mt-8 space-y-5">
        <input type="hidden" name="staffId" value={id} />
        <input type="hidden" name="from" value={dates.from} />
        <input type="hidden" name="until" value={dates.until ?? ""} />
        <Field
          label="Private note (optional)"
          hint="Only the owner and managers see this. Customers never do."
        >
          {(p) => (
            <Input {...p} name="note" maxLength={300} autoComplete="off" />
          )}
        </Field>
        <div className="flex flex-wrap gap-3">
          <SubmitButton pendingLabel="Suspending…" variant="destructive">
            Suspend {person.displayName}
          </SubmitButton>
        </div>
      </form>
    </>
  );
}

export default function SuspendPage(
  props: PageProps<"/dashboard/staff/[id]/suspend">,
) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<PageSkeleton />}>
        <Review {...props} />
      </Suspense>
    </div>
  );
}
