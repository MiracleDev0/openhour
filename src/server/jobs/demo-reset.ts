import "server-only";
// Puts the demo businesses back to a fresh, lived-in state every night, so
// whatever visitors did yesterday is gone and the calendar is around today.
import { revalidateTag } from "next/cache";
import { slugTag } from "@/features/business/queries";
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
    step.run("rebuild", async () => {
      const made = await resetDemo(db);
      // Every service gets a new id, so cached business pages would link to
      // ones that no longer exist. Drop them now rather than within the hour.
      // A failure here mustn't retry the whole rebuild; the cache expires
      // within the hour regardless.
      try {
        for (const { slug } of made)
          revalidateTag(slugTag(slug), { expire: 0 });
      } catch (error) {
        console.error("couldn't clear the demo pages' cache", error);
      }
      return { made };
    }),
);
