import type { Metadata } from "next";
import { signOut } from "@/features/auth/actions";
import { SubmitButton } from "@/ui/submit-button";
import { Wordmark } from "@/ui/wordmark";

export const metadata: Metadata = {
  title: { default: "Set up your business", template: "%s · OpenHour" },
};

export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-16 sm:px-6">
      <header className="flex h-16 items-center justify-between border-b border-rule">
        <Wordmark />
        <form action={signOut}>
          <SubmitButton pendingLabel="Signing out…" variant="ghost" size="sm">
            Sign out
          </SubmitButton>
        </form>
      </header>
      <main className="pt-8 sm:pt-12">{children}</main>
    </div>
  );
}
