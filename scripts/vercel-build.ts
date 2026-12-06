// Vercel's build command. Production deploys apply migrations before building,
// so the new code never runs against an old schema.
import { execSync } from "node:child_process";

const run = (cmd: string) => execSync(cmd, { stdio: "inherit" });

if (process.env.VERCEL_ENV === "production") {
  run("pnpm db:migrate");
}
run("pnpm build");
