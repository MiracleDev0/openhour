"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form";
import { Button } from "@/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/ui/dialog";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";

type InviteAction = (
  state: FormState<{ email: string }>,
  form: FormData,
) => Promise<FormState<{ email: string }>>;

/** Email in, invite link out (the page shows the link after saving). */
export function InviteForm({
  action,
  name,
  submitLabel = "Create invite link",
}: {
  action: InviteAction;
  name: string;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} noValidate className="max-w-xl space-y-4">
      <Field
        label={`${name}'s email`}
        error={state.fieldErrors?.email}
        hint="They'll sign in with this email. Only they can use the link."
      >
        {(p) => (
          <Input
            {...p}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="name@example.com"
            defaultValue={state.values?.email}
            required
          />
        )}
      </Field>
      <FormError message={state.formError} />
      <Button
        type="submit"
        variant="secondary"
        className="w-full sm:w-auto"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Creating…" : submitLabel}
      </Button>
    </form>
  );
}

/** Asks before taking away someone's sign-in. */
export function RemoveAccessButton({
  action,
  staffId,
  name,
}: {
  action: (form: FormData) => Promise<void>;
  staffId: string;
  name: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          Remove sign-in
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Remove {name}&apos;s sign-in?</DialogTitle>
        <DialogDescription>
          They won&apos;t be able to see your business any more. Their profile,
          hours and bookings stay, and you can invite them again later.
        </DialogDescription>
        <form action={action}>
          <input type="hidden" name="staffId" value={staffId} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Keep</Button>
            </DialogClose>
            <Button type="submit" variant="destructive">
              Remove sign-in
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
