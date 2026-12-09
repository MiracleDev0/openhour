import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  can,
  roleFromMember,
  type Permission,
  type Role,
} from "@/core/permissions";
import {
  isSuspendedAt,
  suspensionOf,
  type Suspension,
} from "@/core/suspension";
import { auth } from "./auth";
import { db } from "./db";
import { business, member, organization, staff } from "./db/schema";

export type { Role };

export type BusinessContext = {
  user: { id: string; name: string; email: string };
  sessionId: string;
  businessId: string;
  businessName: string;
  slug: string;
  role: Role;
  /** Their staff profile's suspension, if any (it may be over or not begun). */
  suspension: Suspension | null;
  /** A sample business visitors share (see DEMO_LOCKED). */
  isDemo: boolean;
};

/**
 * What visitors to a demo business can't change: everyone shares the demo
 * owner's account, and invites would email strangers.
 */
export const DEMO_LOCKED: readonly Permission[] = [
  "business.settings",
  "team.invite",
  "team.roles",
];

/**
 * The signed-in user and the business they're working in, or null. The
 * business always comes from the session and the member table, never from
 * request input, so a query can't be pointed at someone else's business.
 * Cached per request.
 */
export const getBusinessContext = cache(
  async (): Promise<
    | BusinessContext
    | { user: BusinessContext["user"]; sessionId: string }
    | null
  > => {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return null;
    const { id, name, email } = session.user;
    const user = { id, name, email };
    const active = session.session.activeOrganizationId ?? null;

    // The active business if they still belong to it, otherwise their first one.
    const memberships = await db
      .select({
        organizationId: member.organizationId,
        role: member.role,
        name: organization.name,
        slug: organization.slug,
        suspendedFrom: staff.suspendedFrom,
        suspendedUntil: staff.suspendedUntil,
        isDemo: business.isDemo,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .leftJoin(business, eq(business.id, member.organizationId))
      .leftJoin(
        staff,
        and(
          eq(staff.businessId, member.organizationId),
          eq(staff.userId, member.userId),
        ),
      )
      .where(eq(member.userId, id))
      .orderBy(asc(member.createdAt));
    const membership =
      memberships.find((m) => m.organizationId === active) ?? memberships[0];

    if (!membership) return { user, sessionId: session.session.id };
    return {
      user,
      sessionId: session.session.id,
      businessId: membership.organizationId,
      businessName: membership.name,
      slug: membership.slug,
      role: roleFromMember(membership.role),
      suspension: suspensionOf(membership),
      isDemo: membership.isDemo ?? false,
    };
  },
);

/** Suspended right now. The owner never is: no one can suspend them. */
export const isPaused = (ctx: BusinessContext, now = new Date()) =>
  ctx.role !== "owner" && isSuspendedAt(ctx.suspension, now);

/**
 * For pages and Server Actions: sends people without a session to sign in,
 * without a business to onboarding, and anyone suspended to /paused.
 */
export async function requireBusiness(): Promise<BusinessContext> {
  const ctx = await getBusinessContext();
  if (!ctx) redirect("/sign-in");
  if (!("businessId" in ctx)) redirect("/onboarding");
  if (isPaused(ctx)) redirect("/paused");
  return ctx;
}

export class NotAllowedError extends Error {
  constructor(message = "Only the business owner can change this.") {
    super(message);
    this.name = "NotAllowedError";
  }
}

/** For Server Actions: refuses anyone the rules don't allow (core/permissions). */
export async function requirePermission(
  permission: Permission,
): Promise<BusinessContext> {
  const ctx = await requireBusiness();
  if (ctx.isDemo && DEMO_LOCKED.includes(permission))
    throw new NotAllowedError("That can't be changed in the demo.");
  if (!can(ctx.role, permission))
    throw new NotAllowedError(
      permission === "team.manage" || permission === "team.invite"
        ? "Only the owner or a manager can change this."
        : undefined,
    );
  return ctx;
}

/** For pages: anyone the rules don't allow goes back to Today. */
export async function requirePermissionPage(
  permission: Permission,
): Promise<BusinessContext> {
  const ctx = await requireBusiness();
  if (!can(ctx.role, permission)) redirect("/dashboard");
  return ctx;
}
