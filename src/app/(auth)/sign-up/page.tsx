import type { Metadata } from "next";
import { SignUpForm } from "@/features/auth/components/sign-up-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="font-display text-display">Create your account</h1>
      <p className="mt-1 mb-6 text-sm text-ink-2">
        You&apos;ll set up your business next.
      </p>
      <SignUpForm />
    </>
  );
}
