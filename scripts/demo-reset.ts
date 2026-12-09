// Rebuilds the demo businesses against DATABASE_URL: `pnpm demo:reset`.
// Production does this nightly through Inngest; this is for local work.
import "dotenv/config";
import { db } from "@/server/db";
import { resetDemo } from "@/features/demo/seed";

async function main() {
  const started = Date.now();
  // --if-missing: seed only if there's no demo yet (the end-to-end tests).
  const made = await resetDemo(db, new Date(), {
    onlyIfMissing: process.argv.includes("--if-missing"),
  });
  for (const m of made) console.log(`${m.slug}: ${m.bookings} bookings`);
  console.log(`Demo reset in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  await db.$client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
