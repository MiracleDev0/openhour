import { expect, test } from "@playwright/test";
import {
  button,
  customerPage,
  fillDetails,
  heading,
  onboardedOwner,
} from "./helpers";

// Needs a real Pusher app: runs locally with keys in .env, skipped in CI.
test.skip(
  !process.env.DATABASE_URL || !process.env.NEXT_PUBLIC_PUSHER_KEY,
  "DATABASE_URL or Pusher keys are not set",
);

const lagosDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(
    new Date(iso),
  );

test("a booking appears on the owner's open diary, and the time goes from other customers' pages", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);

  // Two customers are looking at the same times.
  const booker = await customerPage(browser);
  const watcher = await customerPage(browser);
  for (const c of [booker, watcher]) {
    await c.goto(`/${slug}`);
    await c.getByRole("link", { name: "Book Silk press" }).click();
  }
  const firstTime = booker
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first();
  const href = (await firstTime.getAttribute("href"))!;
  const start = new URL(href, "http://x").searchParams.get("start")!;
  const sameTime = watcher
    .locator(`a[href*="${encodeURIComponent(start)}"]`)
    .filter({ visible: true });
  await expect(sameTime).toHaveCount(1);

  // The owner has that day open.
  await page.goto(`/dashboard?day=${lagosDay(start)}`);
  const diary = page.getByRole("region", { name: "Day diary" });
  await expect(diary.getByRole("link")).toHaveCount(0);
  // Wait until the dashboard is listening before the booking is made.
  await page.waitForFunction(() =>
    performance
      .getEntriesByType("resource")
      .some((r) => r.name.includes("/api/pusher/auth")),
  );

  await firstTime.click();
  await fillDetails(booker, "Tolu Bello");
  // Watch the owner's screen from the moment of booking: the message shows
  // for five seconds only, which can pass while the customer's page loads.
  const arrived = Promise.all([
    expect(diary.getByRole("link", { name: /Tolu Bello/ })).toBeVisible(),
    expect(page.getByText("A new booking just came in.")).toBeVisible(),
  ]);
  await button(booker, "Confirm booking").click();
  await expect(heading(booker, "You're booked, Tolu.")).toBeVisible();

  // No reloads: both screens catch up on their own.
  await arrived;
  await expect(sameTime).toHaveCount(0, { timeout: 5_000 });

  await booker.context().close();
  await watcher.context().close();
});

test("only the business's own members can listen to its dashboard", async ({
  page,
  request,
}) => {
  await onboardedOwner(page);
  // Signed out: refused.
  const anon = await request.post("/api/pusher/auth", {
    form: { socket_id: "123.456", channel_name: "private-business-x" },
  });
  expect(anon.status()).toBe(403);
  // Signed in, asking for another business's channel: refused.
  const other = await page.request.post("/api/pusher/auth", {
    form: {
      socket_id: "123.456",
      channel_name: "private-business-someone-else",
    },
  });
  expect(other.status()).toBe(403);
});
