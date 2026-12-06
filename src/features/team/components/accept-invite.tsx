"use client";

import { useActionState } from "react";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";

export function AcceptInviteForm({
  action,
  businessName,
}: {
  action: (state: { error?: string }) => Promise<{ error?: string }>;
  businessName: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state.error} />
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Joining…" : `Join ${businessName}`}
      </Button>
    </form>
  );
}
