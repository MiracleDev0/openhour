import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { fromRules, unionHours, type WeeklyHours } from "@/core/hours";
import { roleFromMember, type Role } from "@/core/permissions";
import { db } from "@/server/db";
import {
  availabilityRule,
  business,
  member,
  organization,
  previousSlug,
  service,
  staff,
  staffService,
  timeOff,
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
      description: service.description,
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
      isDemo: business.isDemo,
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ids from URLs are untrusted; a malformed one would be a database error. */
export const isUuid = (id: string) => UUID.test(id);

/** Every service, hidden ones too, with who offers it. For the services screen. */
export async function listServices(businessId: string) {
  const rows = await db
    .select()
    .from(service)
    .where(eq(service.businessId, businessId))
    .orderBy(
      desc(service.active),
      asc(service.position),
      asc(service.createdAt),
    );
  const links = rows.length
    ? await db
        .select()
        .from(staffService)
        .where(
          inArray(
            staffService.serviceId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  return rows.map((r) => ({
    ...r,
    staffIds: links.filter((l) => l.serviceId === r.id).map((l) => l.staffId),
  }));
}

/** One service, only if it belongs to the business. */
export async function getService(businessId: string, serviceId: string) {
  if (!isUuid(serviceId)) return null;
  const [row] = await db
    .select()
    .from(service)
    .where(and(eq(service.businessId, businessId), eq(service.id, serviceId)));
  if (!row) return null;
  const links = await db
    .select({ staffId: staffService.staffId })
    .from(staffService)
    .where(eq(staffService.serviceId, serviceId));
  return { ...row, staffIds: links.map((l) => l.staffId) };
}

/**
 * Everyone on the team, with hours and what they offer. People who have left
 * only with includeFormer, for the staff screen's Former staff list.
 */
export async function listStaff(
  businessId: string,
  { includeFormer = false } = {},
) {
  const rows = await db
    .select()
    .from(staff)
    .where(
      and(
        eq(staff.businessId, businessId),
        includeFormer ? undefined : isNull(staff.leftAt),
      ),
    )
    .orderBy(desc(staff.active), asc(staff.position), asc(staff.createdAt));
  const ids = rows.map((r) => r.id);
  const [hours, links, upcoming, members] = await Promise.all([
    hoursByStaff(ids),
    ids.length
      ? db.select().from(staffService).where(inArray(staffService.staffId, ids))
      : Promise.resolve([]),
    ids.length
      ? db
          .select({ staffId: timeOff.staffId })
          .from(timeOff)
          .where(
            and(
              inArray(timeOff.staffId, ids),
              sql`upper(${timeOff.period}) > now()`,
            ),
          )
      : Promise.resolve([]),
    db
      .select({ userId: member.userId, role: member.role })
      .from(member)
      .where(eq(member.organizationId, businessId)),
  ]);
  const roleOf = new Map(
    members.map((m) => [m.userId, roleFromMember(m.role)]),
  );
  return rows.map((r) => ({
    ...r,
    /** The role they sign in with, or null if they don't. */
    role: (r.userId ? roleOf.get(r.userId) : undefined) ?? null,
    hours: hours.get(r.id)!,
    serviceIds: links.filter((l) => l.staffId === r.id).map((l) => l.serviceId),
    upcomingTimeOff: upcoming.filter((t) => t.staffId === r.id).length,
  }));
}

/**
 * One current staff member with hours, services and time off that hasn't
 * ended. Someone who has left isn't returned.
 */
export async function getStaffMember(businessId: string, staffId: string) {
  if (!isUuid(staffId)) return null;
  const [row] = await db
    .select()
    .from(staff)
    .where(
      and(
        eq(staff.businessId, businessId),
        eq(staff.id, staffId),
        isNull(staff.leftAt),
      ),
    );
  if (!row) return null;
  const [hours, links, off] = await Promise.all([
    getStaffHours(staffId),
    db
      .select({ serviceId: staffService.serviceId })
      .from(staffService)
      .where(eq(staffService.staffId, staffId)),
    db
      .select({
        id: timeOff.id,
        period: timeOff.period,
        reason: timeOff.reason,
        addedByRole: timeOff.addedByRole,
      })
      .from(timeOff)
      .where(
        and(
          eq(timeOff.staffId, staffId),
          sql`upper(${timeOff.period}) > now()`,
        ),
      )
      .orderBy(sql`lower(${timeOff.period})`),
  ]);
  return {
    ...row,
    hours,
    serviceIds: links.map((l) => l.serviceId),
    timeOff: off,
  };
}

/** Name, contact details and booking rules, for the settings screen. */
export async function getBusinessSettings(businessId: string) {
  const [row] = await db
    .select({
      name: organization.name,
      slug: organization.slug,
      timezone: business.timezone,
      phone: business.phone,
      address: business.address,
      about: business.about,
      slotIntervalMin: business.slotIntervalMin,
      minNoticeMin: business.minNoticeMin,
      maxAdvanceDays: business.maxAdvanceDays,
      cancelWindowHours: business.cancelWindowHours,
      ownerEmailCopies: business.ownerEmailCopies,
    })
    .from(business)
    .innerJoin(organization, eq(organization.id, business.id))
    .where(eq(business.id, businessId));
  return row ?? null;
}

/** Links this business used before, newest first; they redirect to the current one. */
export async function getPreviousSlugs(businessId: string) {
  const rows = await db
    .select({ slug: previousSlug.slug })
    .from(previousSlug)
    .where(eq(previousSlug.businessId, businessId))
    .orderBy(desc(previousSlug.changedAt));
  return rows.map((r) => r.slug);
}

/**
 * A person on the team and the role they sign in with (null if they don't),
 * for deciding who may change them. Null if they aren't in this business.
 */
export async function getTeamMember(
  businessId: string,
  staffId: string,
): Promise<{ id: string; userId: string | null; role: Role | null } | null> {
  if (!isUuid(staffId)) return null;
  const [row] = await db
    .select({ id: staff.id, userId: staff.userId, memberRole: member.role })
    .from(staff)
    .leftJoin(
      member,
      and(
        eq(member.userId, staff.userId),
        eq(member.organizationId, staff.businessId),
      ),
    )
    .where(
      and(
        eq(staff.id, staffId),
        eq(staff.businessId, businessId),
        // Someone who has left can't be changed.
        isNull(staff.leftAt),
      ),
    );
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    role: row.memberRole ? roleFromMember(row.memberRole) : null,
  };
}
