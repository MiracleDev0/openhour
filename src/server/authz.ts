import "server-only";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./db";
import { member, organization } from "./db/schema";

/** "owner" runs the business; "staff" works in it (Better Auth role "member"). */
export type Role = "owner" | "staff";

export type BusinessContext = {
  user: { id: string; name: string; email: string };
  sessionId: string;
  businessId: string;
  businessName: string;
  slug: string;
  role: Role;
};

const toRole = (role: string): Role =>
  role === "owner" || role === "admin" ? "owner" : "staff";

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
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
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
      role: toRole(membership.role),
    };
  },
);

/** For pages: sends people without a session to sign in, and without a business to onboarding. */
export async function requireBusiness(): Promise<BusinessContext> {
  const ctx = await getBusinessContext();
  if (!ctx) redirect("/sign-in");
  if (!("businessId" in ctx)) redirect("/onboarding");
  return ctx;
}

export class NotAllowedError extends Error {
  constructor(message = "Only the business owner can change this.") {
    super(message);
    this.name = "NotAllowedError";
  }
}

/** For Server Actions that change business settings: the owner only. */
export async function requireOwner(): Promise<BusinessContext> {
  const ctx = await requireBusiness();
  if (ctx.role !== "owner") throw new NotAllowedError();
  return ctx;
}

/** For owner-only pages: staff are sent back to the dashboard. */
export async function requireOwnerPage(): Promise<BusinessContext> {
  const ctx = await requireBusiness();
  if (ctx.role !== "owner") redirect("/dashboard");
  return ctx;
}
