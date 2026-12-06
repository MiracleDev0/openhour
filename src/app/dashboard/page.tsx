import type { Metadata } from "next";
import { Suspense } from "react";
import { signOut } from "@/features/auth/actions";
import { requireUser } from "@/server/session";
import { Button } from "@/ui/button";
import { Wordmark } from "@/ui/wordmark";

export const metadata: Metadata = { title: "Today" };

async function Greeting() {
  const user = await requireUser();
  return (
    <>
      <h1 className="font-display text-display-lg">
        Hello, {user.name.split(" ")[0]}.
      </h1>
      <p className="mt-2 text-base text-ink-2">
        You&apos;re signed in as{" "}
        <span className="[overflow-wrap:anywhere] text-ink">{user.email}</span>.
        Setting up your business comes next.
      </p>
    </>
  );
}

function GreetingSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <div className="h-11 w-64 rounded-sm bg-rule-2" />
      <div className="h-6 w-96 max-w-full rounded-sm bg-rule-2" />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between border-b border-rule">
        <Wordmark />
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </header>
      <main className="py-16">
        <Suspense fallback={<GreetingSkeleton />}>
          <Greeting />
        </Suspense>
      </main>
    </div>
  );
}
