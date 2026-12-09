"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { DEMO_BUSINESSES } from "./data";
import { demoEmail, demoPassword } from "./seed";

/**
 * Form action on the landing page: sign in as a demo business's owner, with
 * no sign-up. The password never leaves the server.
 */
export async function openDemoDashboard(slug: string): Promise<void> {
  if (!DEMO_BUSINESSES.some((b) => b.slug === slug)) redirect("/");
  try {
    await auth.api.signInEmail({
      body: { email: demoEmail(slug, "owner"), password: demoPassword() },
      headers: await headers(),
    });
  } catch (error) {
    // Not set up yet (the nightly job hasn't run), or being rebuilt now.
    console.error("demo sign-in failed", error);
    redirect("/?demo=unavailable#demo");
  }
  redirect("/dashboard");
}
