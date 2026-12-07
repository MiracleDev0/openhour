const STEPS = ["Choose a service", "Pick a time", "Your details"];
const WITH_DEPOSIT = [...STEPS, "Pay the deposit"];

/** "Step 2 of 3 · Pick a time", or "of 4" when there's a deposit to pay. */
export function BookingSteps({
  step,
  deposit = false,
}: {
  step: 1 | 2 | 3 | 4;
  deposit?: boolean;
}) {
  const steps = deposit ? WITH_DEPOSIT : STEPS;
  return (
    <p className="text-xs font-medium text-ink-2">
      Step {step} of {steps.length} · {steps[step - 1]}
    </p>
  );
}
