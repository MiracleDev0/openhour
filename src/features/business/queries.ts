import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { fromRules, unionHours, type WeeklyHours } from "@/core/hours";
import { db } from "@/server/db";
import {
  availabilityRule,
  business,
  organization,
  service,
  staff,
} from "@/server/db/schema";

/** Cache tag for everything shown about one business on public pages. */
export const businessTag = (businessId: string) => `business:${businessId}`;
/** Cache tag for a slug lookup, so a cached "not found" clears when the slug is taken. */
export const slugTag = (slug: string) => `slug:${slug}`;

/** Weekly hours for each of the given staff members. */
async function hoursByStaff(
  staffIds: string[],
): Promise<Map<string, WeeklyHours>> {
  const rules = staffIds.length
    ? await db
        .select({
          staffId: availabilityRule.staffId,
          weekday: availabilityRule.weekday,
          startMin: availabilityRule.startMin,
          endMin: availabilityRule.endMin,
        })
        .from(availabilityRule)
        .where(inArray(availabilityRule.staffId, staffIds))
    : [];
  return new Map(
    staffIds.map((id) => [
      id,
      fromRules(rules.filter((r) => r.staffId === id)),
    ]),
  );
}

/** The staff row for a signed-in member of a business, if they're bookable. */
export async function getStaffForUser(businessId: string, userId: string) {
  const [row] = await db
    .select()
    .from(staff)
    .where(and(eq(staff.businessId, businessId), eq(staff.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function getStaffHours(staffId: string): Promise<WeeklyHours> {
  return (await hoursByStaff([staffId])).get(staffId)!;
}

/** What onboarding still needs. */
export async function getOnboardingState(businessId: string) {
  const [hasHours] = await db
    .select({ id: availabilityRule.id })
    .from(availabilityRule)
    .innerJoin(staff, eq(staff.id, availabilityRule.staffId))
    .where(eq(staff.businessId, businessId))
    .limit(1);
  const [hasService] = await db
    .select({ id: service.id })
    .from(service)
    .where(eq(service.businessId, businessId))
    .limit(1);
  return { hasHours: !!hasHours, hasService: !!hasService };
}

/** The next onboarding page for a business, or null when setup is done. */
export async function nextOnboardingStep(businessId: string) {
  const state = await getOnboardingState(businessId);
  if (!state.hasHours) return "/onboarding/hours";
  if (!state.hasService) return "/onboarding/service";
  return null;
}

/** Setup at a glance, for the dashboard. */
export async function getBusinessSummary(businessId: string) {
  const [settings] = await db
    .select({ timezone: business.timezone })
    .from(business)
    .where(eq(business.id, businessId));
  const staffRows = await db
    .select({ id: staff.id, displayName: staff.displayName })
    .from(staff)
    .where(and(eq(staff.businessId, businessId), eq(staff.active, true)))
    .orderBy(asc(staff.position), asc(staff.createdAt));
  const services = await db
    .select({
      id: service.id,
      name: service.name,
      durationMin: service.durationMin,
      priceKobo: service.priceKobo,
      depositKobo: service.depositKobo,
    })
    .from(service)
    .where(and(eq(service.businessId, businessId), eq(service.active, true)))
    .orderBy(asc(service.position), asc(service.createdAt));
  const hours = await hoursByStaff(staffRows.map((s) => s.id));
  return {
    timezone: settings?.timezone ?? "Africa/Lagos",
    staff: staffRows,
    services,
    openingHours: unionHours([...hours.values()]),
  };
}

/** Everything the public business page shows. Cached until the business changes. */
export async function getPublicBusiness(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(slugTag(slug));

  const [row] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      timezone: business.timezone,
      about: business.about,
      address: business.address,
      phone: business.phone,
    })
    .from(organization)
    .innerJoin(business, eq(business.id, organization.id))
    .where(eq(organization.slug, slug))
    .limit(1);
  if (!row) return null;
  cacheTag(businessTag(row.id));

  const summary = await getBusinessSummary(row.id);
  return {
    ...row,
    services: summary.services,
    openingHours: summary.openingHours,
  };
}
