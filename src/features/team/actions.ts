"use server";

// Team invites. An invite is a link with a long random token; the person must
// sign in with the invited email to use it, so a forwarded link is useless to
// anyone else. The link is emailed to them, and the owner can copy it too.
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canManagePerson } from "@/core/permissions";
import { getTeamMember, isUuid } from "@/features/business/queries";
import { fieldErrors, formText, type FormState } from "@/lib/form";
import { getBusinessContext, requirePermission } from "@/server/authz";
import { emit } from "@/server/jobs/client";
import { db } from "@/server/db";
import {
  invitation,
  member,
  session,
  staff,
  staffInvitation,
  user,
} from "@/server/db/schema";
import { inviteProblem, sameEmail } from "./invite-status";
import { getInvite, INVITE_DAYS } from "./queries";

const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter an email address like name@example.com")),
});

/** A staff profile in the owner's business, or null. */
async function ownStaff(businessId: string, staffId: string) {
  if (!isUuid(staffId)) return null;
  const [row] = await db
    .select({ id: staff.id, userId: staff.userId })
    .from(staff)
    .where(and(eq(staff.id, staffId), eq(staff.businessId, businessId)));
  return row ?? null;
}

/** Creates a fresh invite link for a staff member, replacing any earlier one. */
export async function createInvite(
  staffId: string,
  _: FormState<{ email: string }>,
  form: FormData,
): Promise<FormState<{ email: string }>> {
  const ctx = await requirePermission("team.invite");
  const values = { email: formText(form, "email") };
  const parsed = inviteSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };
  const { email } = parsed.data;

  const profile = await ownStaff(ctx.businessId, staffId);
  const target = await getTeamMember(ctx.businessId, staffId);
  if (
    !profile ||
    !target ||
    !canManagePerson({ role: ctx.role, userId: ctx.user.id }, target)
  )
    return { values, formError: "That person is no longer on your team." };
  if (profile.userId) return { values, formError: "They can already sign in." };

  const [existing] = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(eq(member.organizationId, ctx.businessId), eq(user.email, email)),
    );
  if (existing) {
    return {
      values,
      fieldErrors: {
        email: "Someone on your team already signs in with this email.",
      },
    };
  }

  try {
    await db.transaction(async (tx) => {
      // Only the newest link for a person works.
      const earlier = tx
        .select({ id: staffInvitation.invitationId })
        .from(staffInvitation)
        .where(eq(staffInvitation.staffId, staffId));
      await tx
        .update(invitation)
        .set({ status: "canceled" })
        .where(
          and(
            eq(invitation.status, "pending"),
            inArray(invitation.id, earlier),
          ),
        );
      const token = randomBytes(24).toString("base64url");
      await tx.insert(invitation).values({
        id: token,
        organizationId: ctx.businessId,
        email,
        role: "member",
        status: "pending",
        expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
        inviterId: ctx.user.id,
      });
      await tx.insert(staffInvitation).values({ invitationId: token, staffId });
    });
  } catch (error) {
    console.error("create invite failed", error);
    return {
      values,
      formError:
        "We couldn't create the invite just now. Try again in a minute.",
    };
  }

  await emit({ name: "team/invited", data: { staffId } });
  refresh();
  return { saved: true };
}

/** Form action: stop a pending invite link from working. */
export async function cancelInvite(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.invite");
  await db
    .update(invitation)
    .set({ status: "canceled" })
    .where(
      and(
        eq(invitation.id, formText(form, "token")),
        eq(invitation.organizationId, ctx.businessId),
        eq(invitation.status, "pending"),
      ),
    );
  refresh();
}

/** Form action: the person can no longer sign in to this business. Their staff profile stays. */
export async function removeAccess(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.roles");
  const profile = await ownStaff(ctx.businessId, formText(form, "staffId"));
  if (!profile?.userId || profile.userId === ctx.user.id) return;
  const userId = profile.userId;

  await db.transaction(async (tx) => {
    await tx
      .update(staff)
      .set({ userId: null })
      .where(eq(staff.id, profile.id));
    await tx.delete(member).where(
      and(
        eq(member.organizationId, ctx.businessId),
        eq(member.userId, userId),
        // Owners are never removed this way.
        inArray(member.role, ["member", "admin"]),
      ),
    );
  });
  refresh();
}

/**
 * Form action: make someone who signs in a manager, or staff again. Owner
 * only; the owner's own role never changes this way.
 */
export async function setTeamRole(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.roles");
  const role = formText(form, "role");
  if (role !== "manager" && role !== "staff") return;
  const profile = await ownStaff(ctx.businessId, formText(form, "staffId"));
  if (!profile?.userId || profile.userId === ctx.user.id) return;
  await db
    .update(member)
    .set({ role: role === "manager" ? "admin" : "member" })
    .where(
      and(
        eq(member.organizationId, ctx.businessId),
        eq(member.userId, profile.userId),
        inArray(member.role, ["member", "admin"]),
      ),
    );
  refresh();
}

/**
 * Form action on the invite page: join the business as the invited staff
 * member. Used with useActionState, which also passes the previous state.
 */
export async function acceptInvite(token: string): Promise<{ error?: string }> {
  const ctx = await getBusinessContext();
  const back = `/invite/${token}`;
  if (!ctx) redirect(`/sign-in?next=${encodeURIComponent(back)}`);

  const invite = await getInvite(token);
  if (!invite || inviteProblem(invite)) {
    return { error: "This invite can't be used any more. Ask for a new one." };
  }
  if (!sameEmail(invite.email, ctx.user.email)) {
    return {
      error: `This invite is for ${invite.email}. Sign in with that email to accept it.`,
    };
  }

  const joined = await db.transaction(async (tx) => {
    // Claim the profile only if nobody else has in the meantime.
    const claimed = await tx
      .update(staff)
      .set({ userId: ctx.user.id })
      .where(
        and(
          eq(staff.id, invite.staffId),
          isNull(staff.userId),
          isNull(staff.leftAt),
        ),
      )
      .returning({ id: staff.id });
    if (!claimed.length) return false;
    await tx
      .insert(member)
      .values({
        id: randomUUID(),
        organizationId: invite.businessId,
        userId: ctx.user.id,
        role: "member",
      })
      .onConflictDoNothing();
    await tx
      .update(invitation)
      .set({ status: "accepted" })
      .where(eq(invitation.id, token));
    await tx
      .update(session)
      .set({ activeOrganizationId: invite.businessId })
      .where(eq(session.id, ctx.sessionId));
    return true;
  });
  if (!joined) {
    return {
      error: "Someone has already used this invite. Ask for a new one.",
    };
  }

  redirect("/dashboard");
}
