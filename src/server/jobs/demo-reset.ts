import "server-only";
// Puts the demo businesses back to a fresh, lived-in state every night, so
// whatever visitors did yesterday is gone and the calendar is around today.
import { resetDemo } from "@/features/demo/seed";
import { db } from "../db";
import { inngest } from "./client";

export const demoReset = inngest.createFunction(
  {
    id: "demo-reset",
    triggers: [
      { cron: "TZ=Africa/Lagos 0 3 * * *" },
      // To rebuild it now, e.g. straight after the first deploy.
      { event: "demo/reset" },
    ],
    // One at a time: two resets at once would trip over each other.
    concurrency: { limit: 1 },
  },
  async ({ step }) =>
    step.run("rebuild", async () => ({ made: await resetDemo(db) })),
);
