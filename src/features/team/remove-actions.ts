"use server";

import { and, eq, inArray } from "drizzle-orm";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { canSuspend } from "@/core/permissions";
import { businessTag, getTeamMember } from "@/features/business/queries";
import { formText } from "@/lib/form";
import { requirePermission, type BusinessContext } from "@/server/authz";
import { db } from "@/server/db";
import { invitation, member, staff, staffInvitation } from "@/server/db/schema";
import { applyCover } from "./cover";
import { hasBookings } from "./queries";

/** Removing follows the same rule as suspending: never the owner or yourself. */
async function removable(ctx: BusinessContext, staffId: string) {
  const target = await getTeamMember(ctx.businessId, staffId);
  if (!target) return null;
  return canSuspend({ role: ctx.role, userId: ctx.user.id }, target)
    ? target
    : null;
}

/** Their sign-in to this business and any invite still waiting. */
async function endAccess(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  businessId: string,
  staffId: string,
  userId: string | null,
) {
  if (userId)
    await tx
      .delete(member)
      .where(
        and(
          eq(member.organizationId, businessId),
          eq(member.userId, userId),
          inArray(member.role, ["member", "admin"]),
        ),
      );
  const invites = tx
    .select({ id: staffInvitation.invitationId })
    .from(staffInvitation)
    .where(eq(staffInvitation.staffId, staffId));
  await tx
    .update(invitation)
    .set({ status: "canceled" })
    .where(
      and(inArray(invitation.id, invites), eq(invitation.status, "pending")),
    );
}

/**
 * Form action on the review page: someone has left. They stop signing in
 * and taking bookings, and leave the team list, but their profile is kept so
 * past bookings still name them. Upcoming bookings move to a free colleague
 * at the same time where possible; the rest are cancelled with the apology.
 */
export async function removeFromTeam(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.manage");
  const staffId = formText(form, "staffId");
  const target = await removable(ctx, staffId);
  if (!target) redirect("/dashboard/staff");

  const now = new Date();
  const person = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(staff)
      .set({
        leftAt: now,
        active: false,
        userId: null,
        suspendedFrom: null,
        suspendedUntil: null,
        suspensionNote: null,
        suspendedByRole: null,
      })
      .where(and(eq(staff.id, staffId), eq(staff.businessId, ctx.businessId)))
      .returning({ name: staff.displayName });
    await endAccess(tx, ctx.businessId, staffId, target.userId);
    return row;
  });

  const { moved, cancelled } = await applyCover({
    slug: ctx.slug,
    businessId: ctx.businessId,
    staffId,
    from: now,
    until: null,
    actor: { type: ctx.role, id: ctx.user.id },
    reason: `${person.name} no longer works here`,
  });

  updateTag(businessTag(ctx.businessId));
  redirect(
    `/dashboard/staff?${new URLSearchParams({ removed: person.name, moved: String(moved), cancelled: String(cancelled) })}`,
  );
}

/**
 * Form action: delete someone outright. Only for a profile no one has ever
 * booked, such as one added by mistake; anyone else is removed instead.
 */
export async function deleteStaff(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.manage");
  const staffId = formText(form, "staffId");
  const target = await removable(ctx, staffId);
  if (!target) redirect("/dashboard/staff");
  if (await hasBookings(staffId))
    redirect(`/dashboard/staff/${staffId}/remove`);

  const [row] = await db.transaction(async (tx) => {
    await endAccess(tx, ctx.businessId, staffId, target.userId);
    // The booking foreign key refuses this if a booking arrived meanwhile.
    return tx
      .delete(staff)
      .where(and(eq(staff.id, staffId), eq(staff.businessId, ctx.businessId)))
      .returning({ name: staff.displayName });
  });

  updateTag(businessTag(ctx.businessId));
  redirect(`/dashboard/staff?${new URLSearchParams({ deleted: row.name })}`);
}
