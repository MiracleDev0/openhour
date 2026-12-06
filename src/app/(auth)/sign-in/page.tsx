import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { safeNext } from "@/features/auth/schema";

export const metadata: Metadata = { title: "Sign in" };

async function NextField({
  searchParams,
}: {
  searchParams: PageProps<"/sign-in">["searchParams"];
}) {
  const { next } = await searchParams;
  return <input type="hidden" name="next" value={safeNext(next)} />;
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <>
      <h1 className="font-display text-display">Welcome back</h1>
      <p className="mt-1 mb-6 text-sm text-ink-2">Sign in to run your day.</p>
      {/* The form prerenders; only the ?next= value waits for the request. */}
      <SignInForm>
        <Suspense>
          <NextField searchParams={searchParams} />
        </Suspense>
      </SignInForm>
    </>
  );
}
