// Pure rules about invites, shared by the invite page and the accept action.

type InviteState = {
  status: string;
  expiresAt: Date;
  /** Set once someone has claimed the staff profile. */
  staffUserId: string | null;
};

/** Why an invite can't be used, or null if it can. */
export function inviteProblem(
  invite: InviteState,
  now = new Date(),
): "used" | "cancelled" | "expired" | "taken" | null {
  if (invite.status === "accepted") return "used";
  if (invite.status !== "pending") return "cancelled";
  if (invite.expiresAt <= now) return "expired";
  if (invite.staffUserId) return "taken";
  return null;
}

/** Emails match whatever the capitals or spaces. */
export const sameEmail = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
