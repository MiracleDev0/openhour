import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { signOut } from "@/features/auth/actions";
import { acceptInvite } from "@/features/team/actions";
import { AcceptInviteForm } from "@/features/team/components/accept-invite";
import { inviteProblem, sameEmail } from "@/features/team/invite-status";
import { getInvite } from "@/features/team/queries";
import { getBusinessContext } from "@/server/authz";
import { buttonVariants } from "@/ui/button";
import { SubmitButton } from "@/ui/submit-button";
import { Wordmark } from "@/ui/wordmark";

export const metadata: Metadata = {
  title: "Join your team",
  // Invite links are private.
  robots: { index: false, follow: false },
};

const PROBLEMS = {
  used: "This invite has already been used. If it was you, sign in.",
  cancelled: "This invite was cancelled. Ask for a new link.",
  expired: "This invite has expired. Ask for a new link.",
  taken: "Someone has already joined with this invite. Ask for a new link.",
} as const;

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Expiry depends on the current time, so this always renders per request.
  await connection();
  const [invite, ctx] = await Promise.all([
    getInvite(token),
    getBusinessContext(),
  ]);
  const here = `/invite/${token}`;

  if (!invite) {
    return (
      <>
        <h1 className="font-display text-display">
          This link doesn&apos;t work
        </h1>
        <p className="mt-2 text-sm text-ink-2">
          Check you copied the whole link, or ask for a new one.
        </p>
      </>
    );
  }

  const problem = inviteProblem(invite);
  if (problem) {
    return (
      <>
        <h1 className="font-display text-display">
          Join {invite.businessName}
        </h1>
        <p className="mt-2 text-sm text-ink-2">{PROBLEMS[problem]}</p>
        {problem === "used" ? (
          <Link
            href="/sign-in"
            className={buttonVariants({ className: "mt-6 w-full" })}
          >
            Sign in
          </Link>
        ) : null}
      </>
    );
  }

  const intro = (
    <>
      <h1 className="font-display text-display break-words">
        Join {invite.businessName}
      </h1>
      <p className="mt-2 text-sm text-ink-2">
        {invite.inviterName} invited you to OpenHour as{" "}
        <span className="font-medium text-ink">{invite.staffName}</span>.
        You&apos;ll see your bookings and schedule.
      </p>
    </>
  );

  if (!ctx) {
    const next = encodeURIComponent(here);
    return (
      <>
        {intro}
        <p className="mt-4 rounded-sm border border-rule bg-paper px-3 py-2 text-sm">
          Use <span className="font-medium break-all">{invite.email}</span>
        </p>
        <div className="mt-6 space-y-2">
          <Link
            href={`/sign-up?next=${next}`}
            className={buttonVariants({ size: "lg", className: "w-full" })}
          >
            Create an account
          </Link>
          <Link
            href={`/sign-in?next=${next}`}
            className={buttonVariants({
              variant: "secondary",
              size: "lg",
              className: "w-full",
            })}
          >
            I already have an account
          </Link>
        </div>
      </>
    );
  }

  if (!sameEmail(invite.email, ctx.user.email)) {
    return (
      <>
        {intro}
        <p className="mt-4 text-sm">
          This invite is for{" "}
          <span className="font-medium break-all">{invite.email}</span>, but
          you&apos;re signed in as{" "}
          <span className="font-medium break-all">{ctx.user.email}</span>.
        </p>
        <form action={signOut} className="mt-6">
          <input type="hidden" name="next" value={here} />
          <SubmitButton
            pendingLabel="Signing out…"
            size="lg"
            className="w-full"
          >
            Sign out and switch account
          </SubmitButton>
        </form>
      </>
    );
  }

  return (
    <>
      {intro}
      <div className="mt-6">
        <AcceptInviteForm
          action={acceptInvite.bind(null, token)}
          businessName={invite.businessName}
        />
      </div>
    </>
  );
}

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center">
      <Wordmark className="mb-8" />
      <main className="w-full max-w-sm rounded-md border border-rule bg-surface p-6 sm:p-8">
        <Suspense
          fallback={<div aria-hidden className="h-40 rounded-sm bg-rule-2" />}
        >
          <Invite params={params} />
        </Suspense>
      </main>
    </div>
  );
}
