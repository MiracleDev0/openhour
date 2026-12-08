"use server";

import { randomUUID } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { toRules } from "@/core/hours";
import { nextFreeSlug, slugify } from "@/core/slug";
import {
  fieldErrors,
  formText,
  isUniqueViolation,
  type FormState,
} from "@/lib/form";
import { getBusinessContext, requirePermission } from "@/server/authz";
import { db } from "@/server/db";
import {
  availabilityRule,
  business,
  member,
  organization,
  previousSlug,
  service,
  session,
  staff,
  staffService,
} from "@/server/db/schema";
import { businessTag, getStaffForUser, slugTag } from "./queries";
import {
  businessDetailsSchema,
  serviceSchema,
  weeklyHoursSchema,
} from "./schema";

type BusinessDetails = { name: string; timezone: string; phone: string };

/** Onboarding step 1: create the business, with the owner as its first staff member. */
export async function createBusiness(
  _: FormState<BusinessDetails>,
  form: FormData,
): Promise<FormState<BusinessDetails>> {
  const ctx = await getBusinessContext();
  if (!ctx) redirect("/sign-in");
  if ("businessId" in ctx) redirect("/onboarding/hours");

  const values = {
    name: formText(form, "name"),
    timezone: formText(form, "timezone"),
    phone: formText(form, "phone"),
  };
  const parsed = businessDetailsSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };
  const { name, timezone, phone } = parsed.data;

  const base = slugify(name);
  let slug = "";
  // Two owners can pick the same name at once; the unique constraint decides.
  for (let attempt = 0; attempt < 3 && !slug; attempt++) {
    // Links other businesses used before count as taken: they redirect.
    const [current, previous] = await Promise.all([
      db
        .select({ slug: organization.slug })
        .from(organization)
        .where(like(organization.slug, `${base}%`)),
      db
        .select({ slug: previousSlug.slug })
        .from(previousSlug)
        .where(like(previousSlug.slug, `${base}%`)),
    ]);
    const taken = new Set([...current, ...previous].map((r) => r.slug));
    const candidate = nextFreeSlug(base, taken);
    try {
      await db.transaction(async (tx) => {
        const id = randomUUID();
        await tx.insert(organization).values({ id, name, slug: candidate });
        await tx.insert(business).values({ id, timezone, phone });
        await tx.insert(member).values({
          id: randomUUID(),
          organizationId: id,
          userId: ctx.user.id,
          role: "owner",
        });
        // Most owners do the work themselves, so they're bookable from the start.
        await tx.insert(staff).values({
          businessId: id,
          userId: ctx.user.id,
          displayName: ctx.user.name,
        });
        await tx
          .update(session)
          .set({ activeOrganizationId: id })
          .where(eq(session.id, ctx.sessionId));
      });
      slug = candidate;
    } catch (error) {
      if (!isUniqueViolation(error, "organization_slug_unique")) {
        console.error("create business failed", error);
        return {
          values,
          formError:
            "We couldn't save your business just now. Try again in a minute.",
        };
      }
    }
  }
  if (!slug) {
    return {
      values,
      formError: "That name is very popular right now. Try again in a moment.",
    };
  }

  updateTag(slugTag(slug));
  redirect("/onboarding/hours");
}

/** Onboarding step 2: the owner's weekly hours. */
export async function saveOwnerHours(
  _: FormState<{ hours: string }>,
  form: FormData,
): Promise<FormState<{ hours: string }>> {
  const ctx = await requirePermission("business.settings");
  const parsed = weeklyHoursSchema.safeParse(formText(form, "hours"));
  if (!parsed.success) {
    return { formError: parsed.error.issues.map((i) => i.message).join(" ") };
  }

  const me = await getStaffForUser(ctx.businessId, ctx.user.id);
  if (!me) return { formError: "You're not set up as staff in this business." };

  await db.transaction(async (tx) => {
    await tx
      .delete(availabilityRule)
      .where(eq(availabilityRule.staffId, me.id));
    await tx
      .insert(availabilityRule)
      .values(toRules(parsed.data).map((r) => ({ ...r, staffId: me.id })));
  });

  updateTag(businessTag(ctx.businessId));
  redirect("/onboarding/service");
}

type ServiceInput = {
  name: string;
  durationMin: string;
  priceKobo: string;
  depositKobo: string;
};

/** Onboarding step 3: the first service, offered by every active staff member. */
export async function createFirstService(
  _: FormState<ServiceInput>,
  form: FormData,
): Promise<FormState<ServiceInput>> {
  const ctx = await requirePermission("business.settings");
  const values = {
    name: formText(form, "name"),
    durationMin: formText(form, "durationMin"),
    priceKobo: formText(form, "priceKobo"),
    depositKobo: formText(form, "depositKobo"),
  };
  const parsed = serviceSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };

  await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(service)
      .values({ ...parsed.data, businessId: ctx.businessId })
      .returning({ id: service.id });
    const team = await tx
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.businessId, ctx.businessId), eq(staff.active, true)));
    if (team.length) {
      await tx
        .insert(staffService)
        .values(team.map((s) => ({ staffId: s.id, serviceId: created.id })));
    }
  });

  updateTag(businessTag(ctx.businessId));
  redirect("/onboarding/share");
}
