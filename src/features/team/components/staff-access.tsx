import { baseURL } from "@/server/auth";
import { emailsEnabled } from "@/server/jobs/client";
import { Button } from "@/ui/button";
import { CopyButton } from "@/ui/copy-button";
import type { Role } from "@/core/permissions";
import {
  cancelInvite,
  createInvite,
  removeAccess,
  setTeamRole,
} from "../actions";
import { getStaffAccess } from "../queries";
import { InviteForm, RemoveAccessButton } from "./invite-form";

/** Whether a staff member can sign in, and the invite controls if not. */
export async function StaffAccess({
  person,
  me,
  zone,
  canSetRoles,
}: {
  person: {
    id: string;
    displayName: string;
    userId: string | null;
    role: Role | null;
  };
  me: string;
  zone: string;
  /** The owner: can make someone a manager, or take their sign-in away. */
  canSetRoles: boolean;
}) {
  const { account, invite } = await getStaffAccess(person.id, person.userId);
  const name = person.displayName;

  if (account) {
    const self = person.userId === me;
    const sees =
      person.role === "owner"
        ? " (owner)."
        : person.role === "manager"
          ? " (manager): everyone's day, the team and customers."
          : " and sees their own day.";
    return (
      <div className="space-y-3 rounded-md border border-rule bg-surface px-4 py-3">
        <p className="min-w-0 text-sm break-words">
          {self ? "You sign" : `${name} signs`} in as{" "}
          <span className="font-medium">{account.email}</span>
          {sees}
        </p>
        {canSetRoles && !self && person.role !== "owner" ? (
          <div className="flex flex-wrap items-center gap-2">
            <form action={setTeamRole}>
              <input type="hidden" name="staffId" value={person.id} />
              <input
                type="hidden"
                name="role"
                value={person.role === "manager" ? "staff" : "manager"}
              />
              <Button type="submit" variant="secondary" size="sm">
                {person.role === "manager" ? "Make staff" : "Make manager"}
              </Button>
            </form>
            <RemoveAccessButton
              action={removeAccess}
              staffId={person.id}
              name={name}
            />
          </div>
        ) : null}
        {canSetRoles && !self && person.role !== "manager" ? (
          <p className="text-xs text-ink-2">
            A manager runs the day for everyone: all bookings and customers, the
            team&apos;s hours and time off. They can&apos;t change services,
            prices or settings, or anything about you.
          </p>
        ) : null}
      </div>
    );
  }

  if (invite) {
    const link = new URL(`/invite/${invite.token}`, baseURL).toString();
    const until = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: zone,
    }).format(invite.expiresAt);
    return (
      <div className="space-y-6">
        <div className="rounded-md border border-held/40 bg-held-tint p-4">
          <p className="text-sm text-held">
            Invite waiting for{" "}
            <span className="font-medium">{invite.email}</span>.{" "}
            {emailsEnabled()
              ? "We've emailed them this link; you can also send it yourself."
              : "Send them this link."}{" "}
            It works until {until}.
          </p>
          <p className="mt-2 font-mono text-sm break-all text-ink">{link}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton
              value={link}
              label="Copy invite link"
              variant="primary"
            />
            <form action={cancelInvite}>
              <input type="hidden" name="token" value={invite.token} />
              <Button type="submit" variant="ghost">
                Cancel invite
              </Button>
            </form>
          </div>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink">
            Wrong email? Make a new link
          </summary>
          <div className="mt-4">
            <InviteForm
              action={createInvite.bind(null, person.id)}
              name={name}
              submitLabel="Make a new link"
            />
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">
        {name} can be booked but can&apos;t sign in. Invite them to see their
        own schedule. They won&apos;t be able to change prices, hours or
        settings.
        {canSetRoles
          ? " Once they've joined, you can make them a manager."
          : ""}
      </p>
      <InviteForm action={createInvite.bind(null, person.id)} name={name} />
    </div>
  );
}
