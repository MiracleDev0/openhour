"use client";

import { useActionState } from "react";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import type { PayState } from "../actions";

/** Opens Paystack's checkout for the deposit. */
export function PayDeposit({
  action,
  label,
}: {
  action: (state: PayState) => Promise<PayState>;
  label: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormError message={state.error} />
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Opening payment…" : label}
      </Button>
    </form>
  );
}
