import { describe, expect, it } from "vitest";
import {
  can,
  canManagePerson,
  canOverrule,
  canSuspend,
  roleFromMember,
  type Role,
} from "./permissions";

describe("can", () => {
  const table: [Role, Parameters<typeof can>[1], boolean][] = [
    ["owner", "business.settings", true],
    ["owner", "team.roles", true],
    ["manager", "bookings.all", true],
    ["manager", "customers.view", true],
    ["manager", "team.manage", true],
    ["manager", "team.invite", true],
    ["manager", "team.roles", false],
    ["manager", "services.edit", false],
    ["manager", "business.settings", false],
    ["staff", "bookings.all", false],
    ["staff", "customers.view", false],
    ["staff", "team.manage", false],
    ["staff", "team.invite", false],
  ];
  it.each(table)("%s %s → %s", (role, permission, allowed) => {
    expect(can(role, permission)).toBe(allowed);
  });
});

describe("canManagePerson", () => {
  const owner = { role: "owner" as const, userId: "o" };
  const manager = { role: "manager" as const, userId: "m" };
  const staff = { role: "staff" as const, userId: "s" };

  it("lets the owner manage anyone", () => {
    expect(canManagePerson(owner, { role: "manager", userId: "m" })).toBe(true);
    expect(canManagePerson(owner, { role: "owner", userId: "o" })).toBe(true);
  });

  it("lets a manager manage staff and people without a sign-in", () => {
    expect(canManagePerson(manager, { role: "staff", userId: "s" })).toBe(true);
    expect(canManagePerson(manager, { role: null, userId: null })).toBe(true);
  });

  it("never lets a manager change their own hours or days off", () => {
    expect(canManagePerson(manager, { role: "manager", userId: "m" })).toBe(
      false,
    );
  });

  it("never lets a manager manage the owner or another manager", () => {
    expect(canManagePerson(manager, { role: "owner", userId: "o" })).toBe(
      false,
    );
    expect(canManagePerson(manager, { role: "manager", userId: "m2" })).toBe(
      false,
    );
  });

  it("never lets staff manage anyone", () => {
    expect(canManagePerson(staff, { role: "staff", userId: "s" })).toBe(false);
  });
});

describe("roleFromMember", () => {
  it("maps Better Auth's roles", () => {
    expect(roleFromMember("owner")).toBe("owner");
    expect(roleFromMember("admin")).toBe("manager");
    expect(roleFromMember("member")).toBe("staff");
  });
});

describe("canSuspend", () => {
  const owner = { role: "owner" as const, userId: "o" };
  const manager = { role: "manager" as const, userId: "m" };

  it("lets the owner suspend managers, staff and people without a sign-in", () => {
    expect(canSuspend(owner, { role: "manager", userId: "m" })).toBe(true);
    expect(canSuspend(owner, { role: "staff", userId: "s" })).toBe(true);
    expect(canSuspend(owner, { role: null, userId: null })).toBe(true);
  });

  it("lets a manager suspend staff but not another manager", () => {
    expect(canSuspend(manager, { role: "staff", userId: "s" })).toBe(true);
    expect(canSuspend(manager, { role: "manager", userId: "m2" })).toBe(false);
  });

  it("never the owner, and never yourself", () => {
    expect(canSuspend(owner, { role: "owner", userId: "o" })).toBe(false);
    expect(canSuspend(manager, { role: "owner", userId: "o" })).toBe(false);
    expect(canSuspend(manager, { role: "manager", userId: "m" })).toBe(false);
  });
});

describe("canOverrule", () => {
  it("lets the owner undo anyone's decision", () => {
    expect(canOverrule("owner", "owner")).toBe(true);
    expect(canOverrule("owner", "manager")).toBe(true);
  });

  it("never lets a manager undo the owner's", () => {
    expect(canOverrule("manager", "owner")).toBe(false);
    expect(canOverrule("manager", "manager")).toBe(true);
    expect(canOverrule("manager", null)).toBe(true);
  });
});
