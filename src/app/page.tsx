import Link from "next/link";
import { buttonVariants } from "@/ui/button";
import { StatusTag } from "@/ui/status";
import { Wordmark } from "@/ui/wordmark";

const sample = [
  {
    time: "09:00",
    who: "Adaeze O.",
    what: "Silk press",
    status: "confirmed" as const,
  },
  {
    time: "10:30",
    who: "Tola B.",
    what: "Knotless braids, medium",
    status: "held" as const,
  },
  {
    time: "13:00",
    who: "Kemi A.",
    what: "Wash and style",
    status: "confirmed" as const,
  },
];

export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between border-b border-rule">
        <Wordmark />
        <nav className="flex items-center gap-1">
          <Link
            href="/sign-in"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Sign in
          </Link>
          <Link href="/sign-up" className={buttonVariants({ size: "sm" })}>
            Create an account
          </Link>
        </nav>
      </header>

      <main className="grid flex-1 grid-cols-[minmax(0,1fr)] items-center gap-10 py-10 sm:py-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
        <div className="max-w-md">
          <h1 className="font-display text-display-lg text-ink">
            Booking and payments for people who work by the hour.
          </h1>
          <p className="mt-4 text-base text-ink-2">
            Share one link. Customers pick a time and pay a deposit from their
            phone. You see it on your calendar the moment it happens.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
              Set up your business
            </Link>
          </div>
        </div>

        <section
          aria-label="Example day"
          className="rounded-md border border-rule bg-surface"
        >
          <div className="flex items-baseline justify-between border-b border-rule px-4 py-3">
            <h2 className="font-display text-xl">Friday 11 December</h2>
            <span className="text-xs text-ink-2 tabular">3 booked</span>
          </div>
          <ol>
            {sample.map((b) => (
              <li
                key={b.time}
                className="flex items-center gap-4 border-b border-rule-2 px-4 py-3 last:border-0"
              >
                <span className="w-12 font-mono text-sm text-ink tabular">
                  {b.time}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.who}</span>
                  <span className="block truncate text-xs text-ink-2">
                    {b.what}
                  </span>
                </span>
                <StatusTag status={b.status} />
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}
