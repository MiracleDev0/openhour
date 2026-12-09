"use server";

// Owner-only changes made from the dashboard's setup screens. Every action
// checks the owner's session first, and every id that comes from the page is
// checked against their business before anything is written.
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { defaultWeeklyHours, isOpenAnyDay, toRules } from "@/core/hours";
import { checkSlug } from "@/core/slug";
import { formatInstant, todayIn, wholeDaysToPeriod } from "@/core/time";
import { applyCover, planCover } from "@/features/team/cover";
import {
  fieldErrors,
  formText,
  isUniqueViolation,
  type FormState,
} from "@/lib/form";
import { canManagePerson, canOverrule } from "@/core/permissions";
import { requirePermission, type BusinessContext } from "@/server/authz";
import { db } from "@/server/db";
import {
  availabilityRule,
  business,
  organization,
  previousSlug,
  service,
  staff,
  staffService,
  timeOff,
} from "@/server/db/schema";
import {
  businessTag,
  getBusinessSummary,
  getTeamMember,
  isUuid,
  slugTag,
} from "./queries";
import {
  businessProfileSchema,
  policiesSchema,
  serviceEditorSchema,
  staffSchema,
  timeOffSchema,
  weeklyHoursSchema,
} from "./schema";

const SAVE_FAILED = "We couldn't save that just now. Try again in a minute.";

/** The ids, of those given, that belong to this business's staff. */
async function ownStaffIds(businessId: string, ids: string[]) {
  const valid = ids.filter(isUuid);
  if (!valid.length) return [];
  const rows = await db
    .select({ id: staff.id })
    .from(staff)
    .where(
      and(
        eq(staff.businessId, businessId),
        inArray(staff.id, valid),
        isNull(staff.leftAt),
      ),
    );
  return rows.map((r) => r.id);
}

async function ownServiceIds(businessId: string, ids: string[]) {
  const valid = ids.filter(isUuid);
  if (!valid.length) return [];
  const rows = await db
    .select({ id: service.id })
    .from(service)
    .where(and(eq(service.businessId, businessId), inArray(service.id, valid)));
  return rows.map((r) => r.id);
}

/**
 * Whether the signed-in person may change this team member: in their
 * business, and allowed by the rules (a manager can't change the owner or
 * another manager).
 */
async function mayManage(ctx: BusinessContext, staffId: string) {
  const target = await getTeamMember(ctx.businessId, staffId);
  return (
    !!target && canManagePerson({ role: ctx.role, userId: ctx.user.id }, target)
  );
}

// ── Services ────────────────────────────────────────────────────────────────

type ServiceValues = {
  name: string;
  description: string;
  durationMin: string;
  priceKobo: string;
  depositKobo: string;
  bufferBeforeMin: string;
  bufferAfterMin: string;
  active: string;
  staffIds: string;
};

/** Creates a service (serviceId null) or updates one, then returns to the list. */
export async function saveService(
  serviceId: string | null,
  _: FormState<ServiceValues>,
  form: FormData,
): Promise<FormState<ServiceValues>> {
  const ctx = await requirePermission("services.edit");
  const values: ServiceValues = {
    name: formText(form, "name"),
    description: formText(form, "description"),
    durationMin: formText(form, "durationMin"),
    priceKobo: formText(form, "priceKobo"),
    depositKobo: formText(form, "depositKobo"),
    bufferBeforeMin: formText(form, "bufferBeforeMin"),
    bufferAfterMin: formText(form, "bufferAfterMin"),
    active: formText(form, "active"),
    staffIds: form.getAll("staffIds").map(String).join(","),
  };
  const parsed = serviceEditorSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };
  const { staffIds, ...fields } = parsed.data;
  const team = await ownStaffIds(ctx.businessId, staffIds);

  try {
    const found = await db.transaction(async (tx) => {
      let id = serviceId;
      if (id === null) {
        const [created] = await tx
          .insert(service)
          .values({ ...fields, businessId: ctx.businessId })
          .returning({ id: service.id });
        id = created.id;
      } else {
        if (!isUuid(id)) return false;
        const updated = await tx
          .update(service)
          .set(fields)
          .where(
            and(eq(service.id, id), eq(service.businessId, ctx.businessId)),
          )
          .returning({ id: service.id });
        if (!updated.length) return false;
        await tx.delete(staffService).where(eq(staffService.serviceId, id));
      }
      if (team.length) {
        await tx
          .insert(staffService)
          .values(team.map((staffId) => ({ staffId, serviceId: id })));
      }
      return true;
    });
    if (!found) return { values, formError: "That service no longer exists." };
  } catch (error) {
    console.error("save service failed", error);
    return { values, formError: SAVE_FAILED };
  }

  updateTag(businessTag(ctx.businessId));
  redirect("/dashboard/services");
}

// ── Staff ───────────────────────────────────────────────────────────────────

type StaffValues = { displayName: string; active: string; serviceIds: string };

function staffValues(form: FormData): StaffValues {
  return {
    displayName: formText(form, "displayName"),
    active: formText(form, "active"),
    serviceIds: form.getAll("serviceIds").map(String).join(","),
  };
}

/** Adds someone to the team, working the business's usual hours to start with. */
export async function createStaff(
  _: FormState<StaffValues>,
  form: FormData,
): Promise<FormState<StaffValues>> {
  const ctx = await requirePermission("team.manage");
  const values = { ...staffValues(form), active: "on" };
  const parsed = staffSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };

  const [services, summary] = await Promise.all([
    ownServiceIds(ctx.businessId, parsed.data.serviceIds),
    getBusinessSummary(ctx.businessId),
  ]);
  const hours = isOpenAnyDay(summary.openingHours)
    ? summary.openingHours
    : defaultWeeklyHours();

  let id: string;
  try {
    id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(staff)
        .values({
          businessId: ctx.businessId,
          displayName: parsed.data.displayName,
          position: summary.staff.length,
        })
        .returning({ id: staff.id });
      await tx
        .insert(availabilityRule)
        .values(toRules(hours).map((r) => ({ ...r, staffId: created.id })));
      if (services.length) {
        await tx
          .insert(staffService)
          .values(
            services.map((serviceId) => ({ staffId: created.id, serviceId })),
          );
      }
      return created.id;
    });
  } catch (error) {
    console.error("create staff failed", error);
    return { values, formError: SAVE_FAILED };
  }

  updateTag(businessTag(ctx.businessId));
  redirect(`/dashboard/staff/${id}`);
}

export async function updateStaff(
  staffId: string,
  _: FormState<StaffValues>,
  form: FormData,
): Promise<FormState<StaffValues>> {
  const ctx = await requirePermission("team.manage");
  const values = staffValues(form);
  const parsed = staffSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };
  if (!(await mayManage(ctx, staffId)))
    return { values, formError: "That person is no longer on your team." };
  const services = await ownServiceIds(ctx.businessId, parsed.data.serviceIds);

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(staff)
        .set({
          displayName: parsed.data.displayName,
          active: parsed.data.active,
        })
        .where(eq(staff.id, staffId));
      await tx.delete(staffService).where(eq(staffService.staffId, staffId));
      if (services.length) {
        await tx
          .insert(staffService)
          .values(services.map((serviceId) => ({ staffId, serviceId })));
      }
    });
  } catch (error) {
    console.error("update staff failed", error);
    return { values, formError: SAVE_FAILED };
  }

  updateTag(businessTag(ctx.businessId));
  return { values, saved: true };
}

/** Replaces one staff member's weekly hours. */
export async function saveStaffHours(
  staffId: string,
  _: FormState<{ hours: string }>,
  form: FormData,
): Promise<FormState<{ hours: string }>> {
  const ctx = await requirePermission("team.manage");
  const parsed = weeklyHoursSchema.safeParse(formText(form, "hours"));
  if (!parsed.success) {
    return { formError: parsed.error.issues.map((i) => i.message).join(" ") };
  }
  if (!(await mayManage(ctx, staffId)))
    return { formError: "That person is no longer on your team." };

  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(availabilityRule)
        .where(eq(availabilityRule.staffId, staffId));
      await tx
        .insert(availabilityRule)
        .values(toRules(parsed.data).map((r) => ({ ...r, staffId })));
    });
  } catch (error) {
    console.error("save hours failed", error);
    return { formError: SAVE_FAILED };
  }

  updateTag(businessTag(ctx.businessId));
  return { saved: true };
}

// ── Time off ────────────────────────────────────────────────────────────────

type TimeOffValues = { from: string; to: string; reason: string };

/**
 * Time off can land on bookings. The first submit then saves nothing and
 * returns what would happen to each; submitting the same days again
 * (reviewed matches) adds it and moves or cancels them.
 */
export type TimeOffState = FormState<TimeOffValues> & {
  review?: {
    /** The days reviewed, so changing them asks again. */
    reviewed: string;
    rows: { id: string; when: string; who: string; outcome: string }[];
  };
  /** After saving: what happened to bookings, if there were any. */
  note?: string;
};

export async function addTimeOff(
  staffId: string,
  _: TimeOffState,
  form: FormData,
): Promise<TimeOffState> {
  const ctx = await requirePermission("team.manage");
  const values = {
    from: formText(form, "from"),
    // One day off is the common case, so an empty "to" means the same day.
    to: formText(form, "to") || formText(form, "from"),
    reason: formText(form, "reason"),
  };
  const [settings] = await db
    .select({ timezone: business.timezone })
    .from(business)
    .where(eq(business.id, ctx.businessId));
  const zone = settings?.timezone ?? "Africa/Lagos";
  const parsed = timeOffSchema(todayIn(zone)).safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };
  if (!(await mayManage(ctx, staffId)))
    return { values, formError: "That person is no longer on your team." };

  const period = wholeDaysToPeriod(parsed.data.from, parsed.data.to, zone);
  const days = `${parsed.data.from}/${parsed.data.to}`;
  const away = {
    slug: ctx.slug,
    staffId,
    from: period.start,
    until: period.end,
  };
  const plan = await planCover(away);
  if (plan.length && formText(form, "reviewed") !== days)
    return {
      values,
      review: {
        reviewed: days,
        rows: plan.map((p) => ({
          id: p.bookingId,
          when: formatInstant(p.startsAt, zone, "day-time"),
          who: `${p.customerName}, ${p.serviceName}`,
          outcome: p.to ? `Moves to ${p.to.name}` : "Cancelled",
        })),
      },
    };

  try {
    await db.insert(timeOff).values({
      staffId,
      period,
      reason: parsed.data.reason,
      addedByRole: ctx.role,
    });
  } catch (error) {
    console.error("add time off failed", error);
    return { values, formError: SAVE_FAILED };
  }

  let note: string | undefined;
  if (plan.length) {
    const [person] = await db
      .select({ name: staff.displayName })
      .from(staff)
      .where(eq(staff.id, staffId));
    const { moved, cancelled } = await applyCover({
      ...away,
      businessId: ctx.businessId,
      actor: { type: ctx.role, id: ctx.user.id },
      reason: `${person?.name ?? "The person you booked with"} is away then`,
    });
    const n = (k: number) => (k === 1 ? "1 booking" : `${k} bookings`);
    note = [
      moved ? `${n(moved)} moved to a colleague.` : "",
      cancelled ? `${n(cancelled)} cancelled, with an apology email.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  updateTag(businessTag(ctx.businessId));
  return { saved: true, note };
}

/** Form action for a time-off row's Remove button. */
export async function removeTimeOff(form: FormData): Promise<void> {
  const ctx = await requirePermission("team.manage");
  const id = formText(form, "id");
  if (!isUuid(id)) return;
  const [row] = await db
    .select({ staffId: timeOff.staffId, addedByRole: timeOff.addedByRole })
    .from(timeOff)
    .where(eq(timeOff.id, id));
  if (!row || !(await mayManage(ctx, row.staffId))) return;
  // A manager can't take back time off the owner gave.
  if (!canOverrule(ctx.role, row.addedByRole)) return;
  await db.delete(timeOff).where(eq(timeOff.id, id));
  updateTag(businessTag(ctx.businessId));
}

// ── Settings ────────────────────────────────────────────────────────────────

type ProfileValues = {
  name: string;
  timezone: string;
  phone: string;
  address: string;
  about: string;
};

export async function saveBusinessProfile(
  _: FormState<ProfileValues>,
  form: FormData,
): Promise<FormState<ProfileValues>> {
  const ctx = await requirePermission("business.settings");
  const values = {
    name: formText(form, "name"),
    timezone: formText(form, "timezone"),
    phone: formText(form, "phone"),
    address: formText(form, "address"),
    about: formText(form, "about"),
  };
  const parsed = businessProfileSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };
  const { name, ...details } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(organization)
        .set({ name })
        .where(eq(organization.id, ctx.businessId));
      await tx
        .update(business)
        .set(details)
        .where(eq(business.id, ctx.businessId));
    });
  } catch (error) {
    console.error("save profile failed", error);
    return { values, formError: SAVE_FAILED };
  }

  updateTag(businessTag(ctx.businessId));
  return { values, saved: true };
}

const LINK_TAKEN = "That link is taken. Try another, like adding your area.";

/**
 * Changes the booking link. The old one is kept for this business: opening
 * it redirects to the new one, and no one else can take it.
 */
export async function saveBookingLink(
  _: FormState<{ slug: string }>,
  form: FormData,
): Promise<FormState<{ slug: string }>> {
  const ctx = await requirePermission("business.settings");
  const values = { slug: formText(form, "slug") };
  const checked = checkSlug(values.slug);
  if (!checked.ok) return { values, fieldErrors: { slug: checked.message } };
  const slug = checked.slug;
  const old = ctx.slug;
  if (slug === old) return { values: { slug }, saved: true };

  const [inUse] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(eq(organization.slug, slug), ne(organization.id, ctx.businessId)),
    )
    .limit(1);
  const [onceUsed] = await db
    .select({ businessId: previousSlug.businessId })
    .from(previousSlug)
    .where(eq(previousSlug.slug, slug))
    .limit(1);
  if (inUse || (onceUsed && onceUsed.businessId !== ctx.businessId))
    return { values, fieldErrors: { slug: LINK_TAKEN } };

  try {
    await db.transaction(async (tx) => {
      // Going back to a link they had before: it's current again.
      await tx
        .delete(previousSlug)
        .where(
          and(
            eq(previousSlug.slug, slug),
            eq(previousSlug.businessId, ctx.businessId),
          ),
        );
      await tx
        .insert(previousSlug)
        .values({ slug: old, businessId: ctx.businessId })
        .onConflictDoNothing();
      await tx
        .update(organization)
        .set({ slug })
        .where(eq(organization.id, ctx.businessId));
    });
  } catch (error) {
    // Someone else took it a moment ago.
    if (isUniqueViolation(error))
      return { values, fieldErrors: { slug: LINK_TAKEN } };
    console.error("save booking link failed", error);
    return { values, formError: SAVE_FAILED };
  }

  // Both links' cached pages: the old one now redirects, the new one shows them.
  updateTag(slugTag(old));
  updateTag(slugTag(slug));
  updateTag(businessTag(ctx.businessId));
  refresh();
  return { values: { slug }, saved: true };
}

type PolicyValues = {
  minNoticeMin: string;
  maxAdvanceDays: string;
  cancelWindowHours: string;
  slotIntervalMin: string;
};

export async function savePolicies(
  _: FormState<PolicyValues>,
  form: FormData,
): Promise<FormState<PolicyValues>> {
  const ctx = await requirePermission("business.settings");
  const values = {
    minNoticeMin: formText(form, "minNoticeMin"),
    maxAdvanceDays: formText(form, "maxAdvanceDays"),
    cancelWindowHours: formText(form, "cancelWindowHours"),
    slotIntervalMin: formText(form, "slotIntervalMin"),
  };
  const parsed = policiesSchema.safeParse(values);
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };

  try {
    await db
      .update(business)
      .set(parsed.data)
      .where(eq(business.id, ctx.businessId));
  } catch (error) {
    console.error("save policies failed", error);
    return { values, formError: SAVE_FAILED };
  }

  updateTag(businessTag(ctx.businessId));
  return { values, saved: true };
}

/** Settings: whether the owner gets a copy of the team's booking emails. */
export async function saveEmailCopies(
  _: FormState<{ ownerEmailCopies: string }>,
  form: FormData,
): Promise<FormState<{ ownerEmailCopies: string }>> {
  const ctx = await requirePermission("business.settings");
  const on = form.get("ownerEmailCopies") === "on";
  const values = { ownerEmailCopies: on ? "on" : "" };
  try {
    await db
      .update(business)
      .set({ ownerEmailCopies: on })
      .where(eq(business.id, ctx.businessId));
  } catch (error) {
    console.error("save email copies failed", error);
    return { values, formError: SAVE_FAILED };
  }
  updateTag(businessTag(ctx.businessId));
  return { values, saved: true };
}
