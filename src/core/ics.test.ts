import { describe, expect, it } from "vitest";
import { calendarFile, escapeText, fold } from "./ics";

const event = {
  uid: "b1@openhour",
  start: new Date("2026-12-08T09:00:00Z"),
  end: new Date("2026-12-08T10:00:00Z"),
  summary: "Silk press at Gracey",
  stamp: new Date("2026-12-07T12:00:00Z"),
};

describe("calendarFile", () => {
  it("writes a booking as a UTC event with CRLF line endings", () => {
    const ics = calendarFile({
      ...event,
      location: "12 Allen Avenue, Ikeja",
      url: "https://example.com/gracey/booked/abc",
    });
    expect(ics.split("\r\n")).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//OpenHour//Bookings//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:b1@openhour",
      "SEQUENCE:0",
      "DTSTAMP:20261207T120000Z",
      "DTSTART:20261208T090000Z",
      "DTEND:20261208T100000Z",
      "SUMMARY:Silk press at Gracey",
      "LOCATION:12 Allen Avenue\\, Ikeja",
      "URL:https://example.com/gracey/booked/abc",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });

  it("cancels with the same UID so calendars remove the event", () => {
    const ics = calendarFile({ ...event, method: "CANCEL", sequence: 1 });
    expect(ics).toContain("METHOD:CANCEL\r\n");
    expect(ics).toContain("UID:b1@openhour\r\n");
    expect(ics).toContain("SEQUENCE:1\r\n");
    expect(ics).toContain("STATUS:CANCELLED\r\n");
  });
});

describe("escapeText", () => {
  it("escapes the characters iCalendar gives meaning to", () => {
    expect(escapeText("Braids; long, with\nbeads \\ extras")).toBe(
      "Braids\\; long\\, with\\nbeads \\\\ extras",
    );
  });
});

describe("fold", () => {
  it("leaves short lines alone", () => {
    expect(fold("SUMMARY:Short")).toBe("SUMMARY:Short");
  });

  it("splits long lines at 75 bytes without breaking a character", () => {
    const line = `DESCRIPTION:${"₦".repeat(60)}`; // ₦ is 3 bytes
    const folded = fold(line);
    const parts = folded.split("\r\n");
    for (const p of parts)
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
});
