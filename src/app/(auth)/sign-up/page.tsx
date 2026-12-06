import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUpForm } from "@/features/auth/components/sign-up-form";
import { safeNext } from "@/features/auth/schema";

export const metadata: Metadata = { title: "Create an account" };

type SearchParams = PageProps<"/sign-up">["searchParams"];

const OWNER_INTRO = "You'll set up your business next.";

async function NextField({ searchParams }: { searchParams: SearchParams }) {
  const { next } = await searchParams;
  return (
    <input type="hidden" name="next" value={safeNext(next, "/onboarding")} />
  );
}

/** Invited staff aren't setting up a business, so tell them what happens instead. */
async function Intro({ searchParams }: { searchParams: SearchParams }) {
  const { next } = await searchParams;
  return safeNext(next, "").startsWith("/invite/")
    ? "Use the email address your invite was sent to. You'll join the team next."
    : OWNER_INTRO;
}

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <>
      <h1 className="font-display text-display">Create your account</h1>
      <p className="mt-1 mb-6 text-sm text-ink-2">
        <Suspense fallback={OWNER_INTRO}>
          <Intro searchParams={searchParams} />
        </Suspense>
      </p>
      {/* The form prerenders; only the ?next= value waits for the request. */}
      <SignUpForm>
        <Suspense>
          <NextField searchParams={searchParams} />
        </Suspense>
      </SignUpForm>
    </>
  );
}
