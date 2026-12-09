"use server";

import { and, eq } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { canOverrule, canSuspend } from "@/core/permissions";
import {
  checkSuspensionDates,
  hasEnded,
  suspensionOf,
} from "@/core/suspension";
import { todayIn, wholeDaysToPeriod } from "@/core/time";
import {
  businessTag,
  getBusinessSettings,
  getTeamMember,
} from "@/features/business/queries";
import { formText } from "@/lib/form";
import { requirePermission, type BusinessContext } from "@/server/authz";
import { db } from "@/server/db";
import { staff } from "@/server/db/schema";
import { applyCover } from "./cover";

const NOTE_MAX = 300;

/**
 * Someone `ctx` may suspend, or whose suspension they may change: never a
 * suspension the owner made, if `ctx` is a manager.
 */
async function suspendable(ctx: BusinessContext, staffId: string) {
  const target = await getTeamMember(ctx.businessId, staffId);
  if (!target) return null;
  if (!canSuspend({ role: ctx.role, userId: ctx.user.id }, target)) return null;
  const [row] = await db
    .select({
      suspendedFrom: staff.suspendedFrom,
      suspendedUntil: staff.suspendedUntil,
      suspendedByRole: staff.suspendedByRole,
    })
    .from(staff)
    .where(eq(staff.id, staffId));
  const current = suspensionOf(row);
  if (
    current &&
    !hasEnded(current, new Date()) &&
    !canOverrule(ctx.role, row.suspendedByRole)
  )
    return null;
  return target;
}

/**
 * Form action on the review page: suspend someone and deal with their
 * bookings in the period, each moved to a free colleague or cancelled with
 * the apology email. Anything wrong sends them back to the review page,
 * which shows what.
 */
export async function suspendStaff(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.manage");
  const staffId = formText(form, "staffId");
  const from = formText(form, "from");
  const until = formText(form, "until");
  const note = formText(form, "note").trim();
  const back = `/dashboard/staff/${staffId}/suspend?${new URLSearchParams({ from, until })}`;

  const [target, settings] = await Promise.all([
    suspendable(ctx, staffId),
    getBusinessSettings(ctx.businessId),
  ]);
  if (!target || !settings) redirect("/dashboard/staff");
  const zone = settings.timezone;
  const dates = checkSuspensionDates({ from, until }, todayIn(zone));
  if (!dates.ok || note.length > NOTE_MAX) redirect(back);

  const start = wholeDaysToPeriod(dates.from, dates.from, zone).start;
  const end = dates.until
    ? wholeDaysToPeriod(dates.from, dates.until, zone).end
    : null;
  const [person] = await db
    .update(staff)
    .set({
      suspendedFrom: start,
      suspendedUntil: end,
      suspensionNote: note || null,
      suspendedByRole: ctx.role,
    })
    .where(and(eq(staff.id, staffId), eq(staff.businessId, ctx.businessId)))
    .returning({ name: staff.displayName });

  const { moved, cancelled } = await applyCover({
    slug: ctx.slug,
    businessId: ctx.businessId,
    staffId,
    from: start,
    until: end,
    actor: { type: ctx.role, id: ctx.user.id },
    reason: `${person.name} isn't available then`,
  });

  updateTag(businessTag(ctx.businessId));
  redirect(`/dashboard/staff/${staffId}?suspended=${moved}-${cancelled}`);
}

/**
 * Form action: end a suspension now, or call off one that hasn't started.
 * Bookings already moved or cancelled stay as they are.
 */
export async function liftSuspension(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.manage");
  const staffId = formText(form, "staffId");
  if (!(await suspendable(ctx, staffId))) return;
  await db
    .update(staff)
    .set({
      suspendedFrom: null,
      suspendedUntil: null,
      suspensionNote: null,
      suspendedByRole: null,
    })
    .where(and(eq(staff.id, staffId), eq(staff.businessId, ctx.businessId)));
  updateTag(businessTag(ctx.businessId));
  refresh();
}
