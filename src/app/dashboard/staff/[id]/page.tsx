import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  can,
  canManagePerson,
  canOverrule,
  canSuspend,
} from "@/core/permissions";
import { hasEnded, isSuspendedAt, suspensionOf } from "@/core/suspension";
import { Suspense } from "react";
import { formatPlainDate, periodToWholeDays, todayIn } from "@/core/time";
import { HoursForm } from "@/features/business/components/hours-form";
import { StaffForm } from "@/features/business/components/staff-form";
import { TimeOffForm } from "@/features/business/components/time-off";
import {
  getBusinessSettings,
  getStaffMember,
  getTeamMember,
  listServices,
} from "@/features/business/queries";
import {
  addTimeOff,
  removeTimeOff,
  saveStaffHours,
  updateStaff,
} from "@/features/business/setup-actions";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { StaffAccess } from "@/features/team/components/staff-access";
import {
  SuspendDatesForm,
  SuspensionStatus,
} from "@/features/team/components/suspend";
import { requirePermissionPage } from "@/server/authz";
import { buttonVariants } from "@/ui/button";
import { SubmitButton } from "@/ui/submit-button";

export const metadata: Metadata = { title: "Staff member" };

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="border-t border-rule pt-6 first:border-t-0 first:pt-0"
    >
      <h2 id={id} className="font-display text-xl">
        {title}
      </h2>
      {description ? (
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      ) : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** "?suspended=2-1": two bookings moved, one cancelled. */
function suspendedNote(value: string | string[] | undefined) {
  const m = typeof value === "string" ? /^(\d+)-(\d+)$/.exec(value) : null;
  if (!m) return null;
  const [moved, cancelled] = [Number(m[1]), Number(m[2])];
  const n = (k: number) => (k === 1 ? "1 booking" : `${k} bookings`);
  if (!moved && !cancelled) return "Suspended. They had no bookings to move.";
  return [
    "Suspended.",
    moved ? `${n(moved)} moved to a colleague.` : "",
    cancelled ? `${n(cancelled)} cancelled, with an apology email.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function StaffMember({
  params,
  searchParams,
}: PageProps<"/dashboard/staff/[id]">) {
  const ctx = await requirePermissionPage("team.manage");
  const { id } = await params;
  const done = suspendedNote((await searchParams).suspended);
  const [person, member, services, settings] = await Promise.all([
    getStaffMember(ctx.businessId, id),
    getTeamMember(ctx.businessId, id),
    listServices(ctx.businessId),
    getBusinessSettings(ctx.businessId),
  ]);
  if (!person || !member || !settings) notFound();
  // Managers can't open the owner's or another manager's page.
  if (!canManagePerson({ role: ctx.role, userId: ctx.user.id }, member))
    redirect("/dashboard/staff");
  const zone = settings.timezone;
  const actor = { role: ctx.role, userId: ctx.user.id };
  const suspension = suspensionOf(person);
  const now = new Date();
  const current = suspension && !hasEnded(suspension, now) ? suspension : null;

  return (
    <>
      <PageHeader
        title={person.displayName}
        description={person.userId === ctx.user.id ? "This is you." : undefined}
        back={{ href: "/dashboard/staff", label: "Staff and hours" }}
      />
      {done ? (
        <p
          role="status"
          className="mb-8 rounded-sm border border-ledger/30 bg-ledger-tint px-3 py-2 text-sm"
        >
          {done}
        </p>
      ) : null}
      <div className="space-y-10">
        <Section id="details-title" title="Details">
          <StaffForm
            mode="edit"
            action={updateStaff.bind(null, person.id)}
            services={services}
            initial={person}
          />
        </Section>

        <Section
          id="access-title"
          title="Signing in"
          description="Staff who sign in see their own day. Managers see everyone's day and look after the team. Only the owner changes services, prices and settings."
        >
          {ctx.isDemo ? (
            <p className="text-sm text-ink-2">
              Invites and roles are switched off in the demo, so nobody gets an
              email. In your own business, this is where you invite someone and
              choose whether they&apos;re a manager.
            </p>
          ) : (
            <StaffAccess
              person={{ ...person, role: member.role }}
              me={ctx.user.id}
              zone={zone}
              canSetRoles={can(ctx.role, "team.roles")}
            />
          )}
        </Section>

        <Section
          id="hours-title"
          title="Weekly hours"
          description={`When ${person.displayName} can be booked. Times in ${zone.replaceAll("_", " ")}.`}
        >
          <HoursForm
            initial={person.hours}
            action={saveStaffHours.bind(null, person.id)}
            submitLabel="Save hours"
          />
        </Section>

        <Section
          id="time-off-title"
          title="Time off"
          description="Holidays and days away. Customers can't book these days."
        >
          {person.timeOff.length ? (
            <ul className="mb-6 divide-y divide-rule-2 rounded-md border border-rule bg-surface">
              {person.timeOff.map((t) => {
                const { from, to } = periodToWholeDays(t.period, zone);
                const days =
                  from === to
                    ? formatPlainDate(from)
                    : `${formatPlainDate(from)} – ${formatPlainDate(to)}`;
                return (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-4 px-4 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm tabular">{days}</span>
                      {t.reason ? (
                        <span className="block text-xs break-words text-ink-2">
                          {t.reason}
                        </span>
                      ) : null}
                    </span>
                    {canOverrule(ctx.role, t.addedByRole) ? (
                      <form action={removeTimeOff}>
                        <input type="hidden" name="id" value={t.id} />
                        <SubmitButton
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove time off ${days}`}
                        >
                          Remove
                        </SubmitButton>
                      </form>
                    ) : (
                      <span className="shrink-0 text-xs text-ink-2">
                        Added by the owner
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mb-6 text-sm text-ink-2">No time off booked.</p>
          )}
          <TimeOffForm
            action={addTimeOff.bind(null, person.id)}
            today={todayIn(zone)}
          />
        </Section>

        {canSuspend(actor, member) ? (
          <Section
            id="suspend-title"
            title="Suspend"
            description={`While suspended, ${person.displayName} can't be booked or sign in. Their bookings in that time move to a free colleague where possible; the rest are cancelled with an apology and other times to book. You'll see the list before anything changes.`}
          >
            {current ? (
              <SuspensionStatus
                canLift={canOverrule(ctx.role, person.suspendedByRole)}
                staffId={person.id}
                name={person.displayName}
                from={current.from}
                until={current.until}
                note={person.suspensionNote}
                started={isSuspendedAt(current, now)}
                zone={zone}
              />
            ) : (
              <SuspendDatesForm staffId={person.id} today={todayIn(zone)} />
            )}
          </Section>
        ) : null}

        {canSuspend(actor, member) ? (
          <Section
            id="remove-title"
            title="Remove from team"
            description={`If ${person.displayName} has left. You'll see what happens to their upcoming bookings before anything changes.`}
          >
            <Link
              href={`/dashboard/staff/${person.id}/remove`}
              className={buttonVariants({ variant: "secondary" })}
            >
              Remove {person.displayName}…
            </Link>
          </Section>
        ) : null}
      </div>
    </>
  );
}

export default function StaffMemberPage(
  props: PageProps<"/dashboard/staff/[id]">,
) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<PageSkeleton />}>
        <StaffMember {...props} />
      </Suspense>
    </div>
  );
}
