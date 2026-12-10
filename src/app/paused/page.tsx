import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { formatInstant } from "@/core/time";
import { signOut } from "@/features/auth/actions";
import { getBusinessSettings } from "@/features/business/queries";
import { getBusinessContext, isPaused } from "@/server/authz";
import { SubmitButton } from "@/ui/submit-button";
import { Wordmark } from "@/ui/wordmark";

export const metadata: Metadata = {
  title: "Access paused",
  robots: { index: false, follow: false },
};

async function Paused() {
  // Whether they're suspended depends on the current time.
  await connection();
  const ctx = await getBusinessContext();
  if (!ctx) redirect("/sign-in");
  if (!("businessId" in ctx) || !isPaused(ctx)) redirect("/dashboard");
  const until = ctx.suspension?.until;
  const settings = until ? await getBusinessSettings(ctx.businessId) : null;

  return (
    <>
      <h1 className="font-display text-display break-words">
        Your access is paused
      </h1>
      <p className="mt-2 text-sm text-ink-2">
        {until && settings
          ? `You can't use ${ctx.businessName}'s dashboard until ${formatInstant(until, settings.timezone, "long")}.`
          : `You can't use ${ctx.businessName}'s dashboard until the owner or a manager turns your access back on.`}{" "}
        Customers can&apos;t book you in the meantime. If you think this is a
        mistake, speak to the owner.
      </p>
      <form action={signOut} className="mt-6">
        <SubmitButton
          pendingLabel="Signing out…"
          size="lg"
          variant="secondary"
          className="w-full"
        >
          Sign out
        </SubmitButton>
      </form>
    </>
  );
}

export default function PausedPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center">
      <Wordmark className="mb-8" />
      <main className="w-full max-w-sm rounded-md border border-rule bg-surface p-6 sm:p-8">
        <Suspense
          fallback={<div aria-hidden className="h-40 rounded-sm bg-rule-2" />}
        >
          <Paused />
        </Suspense>
      </main>
    </div>
  );
}
