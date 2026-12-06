const STEPS = ["Choose a service", "Pick a time", "Your details"];

/** "Step 2 of 3 · Pick a time". */
export function BookingSteps({ step }: { step: 1 | 2 | 3 }) {
  return (
    <p className="text-xs font-medium text-ink-2">
      Step {step} of {STEPS.length} · {STEPS[step - 1]}
    </p>
  );
}
