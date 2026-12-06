const STEPS = [
  "Your business",
  "Opening hours",
  "First service",
  "Share your link",
];

/** "Step 2 of 4 · Opening hours", with a progress bar. */
export function StepHeader({
  step,
  title,
  description,
}: {
  step: 1 | 2 | 3 | 4;
  title: string;
  description: string;
}) {
  return (
    <header className="mb-8">
      <p className="text-xs font-medium text-ink-2">
        Step {step} of {STEPS.length} · {STEPS[step - 1]}
      </p>
      <div
        className="mt-3 grid grid-cols-4 gap-1"
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={STEPS.length}
        aria-valuenow={step}
        aria-valuetext={`Step ${step} of ${STEPS.length}`}
      >
        {STEPS.map((s, i) => (
          <span
            key={s}
            className={`h-1 rounded-full ${i < step ? "bg-ink" : "bg-rule"}`}
          />
        ))}
      </div>
      <h1 className="mt-8 font-display text-display sm:text-display-lg">
        {title}
      </h1>
      <p className="mt-2 text-base text-ink-2">{description}</p>
    </header>
  );
}

export function StepSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <div className="h-9 w-full rounded-sm bg-rule-2" />
      <div className="h-9 w-full rounded-sm bg-rule-2" />
      <div className="h-9 w-2/3 rounded-sm bg-rule-2" />
    </div>
  );
}
