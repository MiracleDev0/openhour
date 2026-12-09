// Who on the team is emailed about a booking.

/**
 * Who on the team hears about a booking: the staff member it's with (if they
 * sign in) and the owner, once each, never whoever did it. The owner's copy
 * can be turned off in Settings (ownerCopies), but a booking with the owner
 * themselves still reaches them. Pure, for tests.
 */
export function teamRecipients(input: {
  staff: { userId: string; email: string } | null;
  owners: { userId: string; email: string }[];
  byUserId?: string;
  ownerCopies?: boolean;
}): { email: string; forStaff: boolean }[] {
  const out: { userId: string; email: string; forStaff: boolean }[] = [];
  if (input.staff) out.push({ ...input.staff, forStaff: true });
  if (input.ownerCopies ?? true)
    for (const o of input.owners)
      if (!out.some((r) => r.userId === o.userId))
        out.push({ ...o, forStaff: false });
  return out
    .filter((r) => r.userId !== input.byUserId)
    .map(({ email, forStaff }) => ({ email, forStaff }));
}
