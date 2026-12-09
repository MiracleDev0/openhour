import { describe, expect, it } from "vitest";
import { teamRecipients } from "./team-recipients";

const owner = { userId: "o", email: "owner@example.com" };
const tunde = { userId: "t", email: "tunde@example.com" };

describe("teamRecipients", () => {
  it("tells the staff member and copies the owner", () => {
    expect(teamRecipients({ staff: tunde, owners: [owner] })).toEqual([
      { email: "tunde@example.com", forStaff: true },
      { email: "owner@example.com", forStaff: false },
    ]);
  });

  it("sends the owner one email when the booking is with them", () => {
    expect(teamRecipients({ staff: owner, owners: [owner] })).toEqual([
      { email: "owner@example.com", forStaff: true },
    ]);
  });

  it("copies only the owner when the staff member doesn't sign in", () => {
    expect(teamRecipients({ staff: null, owners: [owner] })).toEqual([
      { email: "owner@example.com", forStaff: false },
    ]);
  });

  it("leaves out whoever made the booking", () => {
    expect(
      teamRecipients({ staff: tunde, owners: [owner], byUserId: "o" }),
    ).toEqual([{ email: "tunde@example.com", forStaff: true }]);
    expect(
      teamRecipients({ staff: tunde, owners: [owner], byUserId: "t" }),
    ).toEqual([{ email: "owner@example.com", forStaff: false }]);
  });
});

describe("teamRecipients with the owner's copies off", () => {
  it("still tells the staff member, and the owner about their own bookings", () => {
    expect(
      teamRecipients({ staff: tunde, owners: [owner], ownerCopies: false }),
    ).toEqual([{ email: "tunde@example.com", forStaff: true }]);
    expect(
      teamRecipients({ staff: owner, owners: [owner], ownerCopies: false }),
    ).toEqual([{ email: "owner@example.com", forStaff: true }]);
    expect(
      teamRecipients({ staff: null, owners: [owner], ownerCopies: false }),
    ).toEqual([]);
  });
});
