import "server-only";
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/server/db";
import {
  booking,
  invitation,
  organization,
  staff,
  staffInvitation,
  user,
} from "@/server/db/schema";

/** How long an invite link works. */
export const INVITE_DAYS = 7;

/** Whether a staff member can sign in, or has an invite waiting. */
export async function getStaffAccess(staffId: string, userId: string | null) {
  const [account] = userId
    ? await db
        .select({ name: user.name, email: user.email })
        .from(user)
        .where(eq(user.id, userId))
    : [];
  const [invite] = await db
    .select({
      token: invitation.id,
      email: invitation.email,
      expiresAt: invitation.expiresAt,
    })
    .from(staffInvitation)
    .innerJoin(invitation, eq(invitation.id, staffInvitation.invitationId))
    .where(
      and(
        eq(staffInvitation.staffId, staffId),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(invitation.createdAt))
    .limit(1);
  return { account: account ?? null, invite: invite ?? null };
}

/** Pending invites per staff member, for the staff list. */
export async function pendingInviteStaffIds(businessId: string) {
  const rows = await db
    .select({ staffId: staffInvitation.staffId })
    .from(staffInvitation)
    .innerJoin(invitation, eq(invitation.id, staffInvitation.invitationId))
    .where(
      and(
        eq(invitation.organizationId, businessId),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    );
  return new Set(rows.map((r) => r.staffId));
}

/** Everything the invite page shows. The token is the secret, so anyone holding it may see this. */
export async function getInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await db
    .select({
      token: invitation.id,
      email: invitation.email,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      businessId: organization.id,
      businessName: organization.name,
      inviterName: user.name,
      staffId: staff.id,
      staffName: staff.displayName,
      staffUserId: staff.userId,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .innerJoin(staffInvitation, eq(staffInvitation.invitationId, invitation.id))
    .innerJoin(staff, eq(staff.id, staffInvitation.staffId))
    .where(eq(invitation.id, token));
  return row ?? null;
}

export type Invite = NonNullable<Awaited<ReturnType<typeof getInvite>>>;

/** Whether anyone has ever booked them, so their name is part of history. */
export async function hasBookings(staffId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: booking.id })
    .from(booking)
    .where(eq(booking.staffId, staffId))
    .limit(1);
  return !!row;
}
