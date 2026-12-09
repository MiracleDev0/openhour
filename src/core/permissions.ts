// Who can do what in a business. Every page and Server Action asks here
// instead of checking roles itself, so the rules live in one place.
//
// - The owner can do everything.
// - A manager runs the day for everyone: all bookings, customers, the team's
//   hours and time off, new staff. Money, the business's identity, services
//   and prices, and who is a manager stay with the owner.
// - Staff see and run their own day.
//
// Whether someone takes bookings is separate from their role: an owner or a
// manager can be bookable too.

export type Role = "owner" | "manager" | "staff";

/** Better Auth's member roles, as OpenHour names them. */
export function roleFromMember(memberRole: string): Role {
  if (memberRole === "owner") return "owner";
  if (memberRole === "admin") return "manager";
  return "staff";
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
};

const RULES = {
  /** Everyone's bookings and calendar, not just their own; add, cancel, mark any. */
  "bookings.all": ["owner", "manager"],
  /** The customers list and each customer's history. */
  "customers.view": ["owner", "manager"],
  /** The team list, adding staff, and their details, hours and time off. */
  "team.manage": ["owner", "manager"],
  /** Invite someone to sign in as staff. */
  "team.invite": ["owner", "manager"],
  /** Make someone a manager or staff; take away someone's sign-in. */
  "team.roles": ["owner"],
  /** Services and prices. */
  "services.edit": ["owner"],
  /** Business details, booking link, booking rules and deposits. */
  "business.settings": ["owner"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof RULES;

export function can(role: Role, permission: Permission): boolean {
  return (RULES[permission] as readonly Role[]).includes(role);
}

/**
 * Whether `actor` can change a team member's profile, hours or time off.
 * The owner can change anyone's. A manager can change staff and people who
 * don't sign in; never their own (their hours and days off are the owner's
 * call), the owner's, or another manager's.
 */
export function canManagePerson(
  actor: { role: Role; userId: string },
  target: { role: Role | null; userId: string | null },
): boolean {
  if (!can(actor.role, "team.manage")) return false;
  if (actor.role === "owner") return true;
  if (target.userId && target.userId === actor.userId) return false;
  return target.role === null || target.role === "staff";
}

/**
 * Whether `actor` can undo a decision (lift a suspension, remove time off)
 * made by someone in `decidedBy`: a manager can't overrule the owner. A
 * decision from before this was recorded (null) is anyone's to undo.
 */
export function canOverrule(actor: Role, decidedBy: string | null): boolean {
  if (actor === "owner") return true;
  return decidedBy !== "owner";
}

/**
 * Whether `actor` can suspend a team member: anyone they can manage, except
 * themselves and the owner, whom no one can suspend.
 */
export function canSuspend(
  actor: { role: Role; userId: string },
  target: { role: Role | null; userId: string | null },
): boolean {
  if (target.role === "owner") return false;
  if (target.userId && target.userId === actor.userId) return false;
  return canManagePerson(actor, target);
}
