"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { formatNaira } from "@/core/money";
import type { BookingStatus } from "@/core/booking-state";
import { cn } from "@/lib/cn";
import type { FormState } from "@/lib/form";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { controlClass, Field } from "@/ui/input";
import { StatusTag } from "@/ui/status";
import { cancelForBusiness, setOutcome } from "../actions";

/**
 * The booking's status, with Completed and No-show once it has started.
 * The tag changes as soon as you click; if the server says no, it goes back
 * and says why.
 */
export function OutcomeControls({
  bookingId,
  status,
  canMark,
}: {
  bookingId: string;
  status: BookingStatus;
  canMark: boolean;
}) {
  const [shown, setShown] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  const mark = (outcome: "complete" | "mark_no_show") =>
    startTransition(async () => {
      setProblem(null);
      setShown(outcome === "complete" ? "completed" : "no_show");
      const result = await setOutcome(bookingId, outcome);
      if (!result.ok) setProblem(result.reason);
    });

  return (
    <div className="space-y-3">
      <StatusTag status={shown} />
      {canMark && shown === "confirmed" ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={pending} onClick={() => mark("complete")}>
            Mark completed
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => mark("mark_no_show")}
          >
            Mark no-show
          </Button>
        </div>
      ) : null}
      <FormError message={problem ?? undefined} />
    </div>
  );
}

const textareaClass = cn(controlClass, "h-auto py-2 sm:h-auto");

/**
 * Cancelling asks for a reason and says what happens to the deposit before
 * anything changes.
 */
export function CancelBooking({
  bookingId,
  refundKobo,
}: {
  bookingId: string;
  /** The deposit that will go back, if one was paid. */
  refundKobo: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<
    FormState<{ reason: string }>,
    FormData
  >(cancelForBusiness, {});

  if (!open)
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Cancel booking…
      </Button>
    );

  return (
    <form
      action={action}
      className="space-y-4 rounded-md border border-clay/30 bg-surface p-4"
    >
      <input type="hidden" name="bookingId" value={bookingId} />
      <Field
        label="Why are you cancelling?"
        error={state.fieldErrors?.reason}
        hint="The customer sees this in their email."
      >
        {(props) => (
          <textarea
            {...props}
            name="reason"
            rows={2}
            maxLength={300}
            autoFocus
            defaultValue={state.values?.reason}
            className={textareaClass}
          />
        )}
      </Field>
      <p className="text-sm">
        {refundKobo
          ? `Their ${formatNaira(refundKobo)} deposit will be refunded in full.`
          : "No deposit was paid, so there's nothing to refund."}
      </p>
      <FormError message={state.formError} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="destructive"
          size="sm"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? "Cancelling…" : "Cancel booking"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => setOpen(false)}
        >
          Keep it
        </Button>
      </div>
    </form>
  );
}
