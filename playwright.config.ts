import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3000);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;
const PAYSTACK_STAND_IN = "http://localhost:4010";
/** Shared only with the stand-in; not a real key. */
const E2E_PAYSTACK_KEY = "sk_test_e2e_stand_in";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  // Locally the database may be a remote Neon branch that sleeps when idle;
  // the first request wakes it, and every query crosses the network.
  timeout: 90_000,
  expect: { timeout: 30_000 },
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  // Against a production build, as in CI. Skip when pointing at a deployed URL.
  // Payments go to a local Paystack stand-in, never the real Paystack.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: "node e2e/paystack-stand-in.mjs",
          url: `${PAYSTACK_STAND_IN}/health`,
          env: { STAND_IN_PORT: "4010", PAYSTACK_SECRET_KEY: E2E_PAYSTACK_KEY },
          reuseExistingServer: false,
        },
        {
          command: `pnpm start --port ${port}`,
          url: baseURL,
          env: {
            PAYSTACK_API_URL: PAYSTACK_STAND_IN,
            PAYSTACK_SECRET_KEY: E2E_PAYSTACK_KEY,
            // Test bookings must never reach the real Inngest.
            NO_BACKGROUND_JOBS: "1",
          },
          // A server already running would be talking to the real Paystack.
          reuseExistingServer: false,
          timeout: 120_000,
        },
      ],
});
