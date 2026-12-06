import Link from "next/link";
import { buttonVariants } from "@/ui/button";
import { Wordmark } from "@/ui/wordmark";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
      <Wordmark className="mb-10" />
      <h1 className="font-display text-display">
        We couldn&apos;t find that page.
      </h1>
      <p className="mt-2 text-ink-2">
        If you followed a booking link, check it with the business that sent it.
      </p>
      <Link
        href="/"
        className={`${buttonVariants({ variant: "secondary" })} mt-8`}
      >
        Go to the home page
      </Link>
    </div>
  );
}
