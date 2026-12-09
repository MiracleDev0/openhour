import { describe, expect, it } from "vitest";
import { parseTime, weekdayOf } from "@/core/time";
import { DEMO_BUSINESSES } from "./data";
import {
  daysOffFor,
  peopleOf,
  planDemoBookings,
  seededRandom,
} from "./schedule";

const today = "2027-03-10";
const nowMin = 13 * 60;

describe.each(DEMO_BUSINESSES)("the demo calendar for $name", (biz) => {
  const plan = planDemoBookings(biz, { today, nowMin });
  const people = peopleOf(biz);

  it("has an owner, a manager and at least three staff", () => {
    expect(biz.staff.length).toBeGreaterThanOrEqual(3);
    expect(people.length).toBeGreaterThanOrEqual(5);
  });

  it("is busy enough to look lived-in", () => {
    expect(plan.filter((b) => b.date < today).length).toBeGreaterThan(100);
    expect(plan.filter((b) => b.date > today).length).toBeGreaterThan(20);
  });

  it("never double-books anyone, buffers included", () => {
    const byPersonDay = new Map<string, typeof plan>();
    for (const b of plan) {
      const key = `${b.person}:${b.date}`;
      byPersonDay.set(key, [...(byPersonDay.get(key) ?? []), b]);
    }
    for (const day of byPersonDay.values()) {
      const sorted = [...day].sort((a, b) => a.startMin - b.startMin);
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const after = biz.services[prev.service].bufferAfterMin ?? 0;
        expect(sorted[i].startMin).toBeGreaterThanOrEqual(prev.endMin + after);
      }
    }
  });

  it("only books people for services they do, inside their hours", () => {
    for (const b of plan) {
      const person = people[b.person];
      const service = biz.services[b.service];
      if (person.services) expect(person.services).toContain(service.name);
      const hours = person.hours.filter(([d]) => d === weekdayOf(b.date));
      expect(
        hours.some(
          ([, from, to]) =>
            b.startMin >= parseTime(from)! && b.endMin <= parseTime(to)!,
        ),
      ).toBe(true);
    }
  });

  it("finishes the past and leaves the future open", () => {
    for (const b of plan) {
      const done = b.date < today || (b.date === today && b.endMin <= nowMin);
      if (done) expect(b.status).not.toBe("confirmed");
      else expect(["confirmed", "cancelled"]).toContain(b.status);
    }
  });

  it("keeps a staff member's days off clear", () => {
    for (const { person, date } of daysOffFor(today))
      expect(plan.some((b) => b.person === person && b.date === date)).toBe(
        false,
      );
  });

  it("is the same every time for the same day", () => {
    expect(planDemoBookings(biz, { today, nowMin })).toEqual(plan);
  });
});

describe("seededRandom", () => {
  it("repeats for a seed and differs between seeds", () => {
    const a = seededRandom("x");
    const b = seededRandom("x");
    const c = seededRandom("y");
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect([c(), c(), c()]).not.toEqual(first);
    for (const n of first) expect(n >= 0 && n < 1).toBe(true);
  });
});
