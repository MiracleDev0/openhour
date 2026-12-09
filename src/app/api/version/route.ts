// Which commit is live, so the Inngest sync workflow can wait for a deploy
// to finish before asking Inngest to read the new function list. Vercel sets
// VERCEL_GIT_COMMIT_SHA; it's already public on GitHub.
import { connection } from "next/server";

export async function GET() {
  await connection();
  return Response.json({ sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null });
}
