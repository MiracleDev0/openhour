import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { canSuspend } from "@/core/permissions";
import {
  getBusinessSettings,
  getStaffMember,
  getTeamMember,
} from "@/features/business/queries";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { CoverPlan } from "@/features/team/components/suspend";
import { planCover } from "@/features/team/cover";
import { hasBookings } from "@/features/team/queries";
import { deleteStaff, removeFromTeam } from "@/features/team/remove-actions";
import { requirePermissionPage } from "@/server/authz";
import { SubmitButton } from "@/ui/submit-button";

export const metadata: Metadata = { title: "Remove from team" };

async function Review({ params }: PageProps<"/dashboard/staff/[id]/remove">) {
  const ctx = await requirePermissionPage("team.manage");
  const { id } = await params;
  // Which bookings are still to come depends on the current time.
  await connection();
  const [person, member, settings] = await Promise.all([
    getStaffMember(ctx.businessId, id),
    getTeamMember(ctx.businessId, id),
    getBusinessSettings(ctx.businessId),
  ]);
  if (!person || !member || !settings) notFound();
  if (!canSuspend({ role: ctx.role, userId: ctx.user.id }, member))
    redirect(`/dashboard/staff/${id}`);
  const name = person.displayName;
  const back = { href: `/dashboard/staff/${id}`, label: name };

  // Never booked: nothing to keep, so they can go completely.
  if (!(await hasBookings(id)))
    return (
      <>
        <PageHeader
          title={`Delete ${name}`}
          description={`No one has ever booked ${name}, so there's nothing to keep. Deleting removes them, their hours and time off${person.userId ? ", and their sign-in to this business" : ""}. This can't be undone.`}
          back={back}
        />
        <form action={deleteStaff}>
          <input type="hidden" name="staffId" value={id} />
          <SubmitButton variant="destructive" pendingLabel="Deleting…">
            Delete {name}
          </SubmitButton>
        </form>
      </>
    );

  const plan = await planCover({
    slug: ctx.slug,
    staffId: id,
    from: new Date(),
    until: null,
  });

  return (
    <>
      <PageHeader
        title={`Remove ${name} from the team`}
        description={`For someone who has left. ${name} stops taking bookings${person.userId ? " and can no longer sign in" : ""}, and moves to Former staff. Past bookings still show their name.`}
        back={back}
      />
      <section aria-labelledby="bookings-title" className="space-y-4">
        <h2 id="bookings-title" className="font-display text-xl">
          Their upcoming bookings
        </h2>
        <CoverPlan
          plan={plan}
          name={name}
          zone={settings.timezone}
          when="coming up"
        />
      </section>
      <form action={removeFromTeam} className="mt-8">
        <input type="hidden" name="staffId" value={id} />
        <SubmitButton variant="destructive" pendingLabel="Removing…">
          Remove {name}
        </SubmitButton>
      </form>
    </>
  );
}

export default function RemovePage(
  props: PageProps<"/dashboard/staff/[id]/remove">,
) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<PageSkeleton />}>
        <Review {...props} />
      </Suspense>
    </div>
  );
}
