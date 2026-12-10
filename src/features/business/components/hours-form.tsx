"use client";

import { useActionState, useId, useState } from "react";
import type { FormState } from "@/lib/form";
import {
  validateWeeklyHours,
  WEEKDAY_NAMES,
  WEEKDAYS,
  type TimeRange,
  type Weekday,
  type WeeklyHours,
} from "@/core/hours";
import { formatTime, parseTime } from "@/core/time";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { controlClass } from "@/ui/input";
import { SavedNote } from "@/ui/saved-note";

const MAX_RANGES = 2;

/** `<input type="time">` can't show 24:00, so a closing time of 00:00 means midnight. */
const toInput = (minutes: number) => formatTime(minutes === 1440 ? 0 : minutes);
const fromInput = (value: string, isEnd: boolean) => {
  const m = parseTime(value);
  return m === 0 && isEnd ? 1440 : m;
};

type HoursAction = (
  state: FormState<{ hours: string }>,
  form: FormData,
) => Promise<FormState<{ hours: string }>>;

type HoursFormProps = {
  initial: WeeklyHours;
  /** Saves the hours; onboarding's version moves on to the next step. */
  action: HoursAction;
  submitLabel?: string;
};

export function HoursForm({
  initial,
  action: save,
  submitLabel = "Continue",
}: HoursFormProps) {
  const [state, action, pending] = useActionState(save, {});
  const [hours, setHours] = useState<WeeklyHours>(initial);
  const problems = validateWeeklyHours(hours);
  const nothingOpen = WEEKDAYS.every((d) => hours[d].length === 0);

  const setDay = (day: Weekday, ranges: TimeRange[]) =>
    setHours((h) => ({ ...h, [day]: ranges }));

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="hours" value={JSON.stringify(hours)} />

      <fieldset>
        <legend className="sr-only">Weekly opening hours</legend>
        <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface">
          {WEEKDAYS.map((day) => (
            <DayRow
              key={day}
              day={day}
              ranges={hours[day]}
              onChange={(r) => setDay(day, r)}
              problem={problems.find((p) => p.weekday === day)?.message}
            />
          ))}
        </ul>
      </fieldset>

      {nothingOpen ? (
        <p className="text-sm text-clay">
          Open at least one day so customers can book.
        </p>
      ) : null}
      <FormError message={state.formError} />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size="lg"
          className="w-full sm:w-auto"
          pending={pending}
          disabled={problems.length > 0 || nothingOpen}
          aria-busy={pending}
        >
          {pending ? "Saving…" : submitLabel}
        </Button>
        <SavedNote show={!!state.saved && !pending} />
      </div>
    </form>
  );
}

function DayRow({
  day,
  ranges,
  onChange,
  problem,
}: {
  day: Weekday;
  ranges: TimeRange[];
  onChange: (ranges: TimeRange[]) => void;
  problem?: string;
}) {
  const id = useId();
  const open = ranges.length > 0;
  const name = WEEKDAY_NAMES[day].long;

  const update = (i: number, key: "start" | "end", value: string) => {
    const minutes = fromInput(value, key === "end");
    if (minutes === null) return;
    onChange(ranges.map((r, j) => (j === i ? { ...r, [key]: minutes } : r)));
  };

  return (
    <li className="grid gap-3 px-4 py-3 sm:grid-cols-[9rem_1fr] sm:items-start">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 sm:min-h-9">
        <input
          type="checkbox"
          checked={open}
          onChange={(e) =>
            onChange(e.target.checked ? [{ start: 9 * 60, end: 18 * 60 }] : [])
          }
          className="size-4 accent-ledger"
          aria-describedby={problem ? `${id}-problem` : undefined}
        />
        <span className="font-medium">{name}</span>
      </label>

      <div className="space-y-2">
        {!open ? (
          <p className="flex min-h-9 items-center text-ink-2">Closed</p>
        ) : (
          ranges.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                step={900}
                aria-label={`${name} opens${ranges.length > 1 ? ` (${i + 1})` : ""}`}
                value={toInput(r.start)}
                onChange={(e) => update(i, "start", e.target.value)}
                className={cn(controlClass, "w-28 tabular sm:w-32")}
                aria-invalid={problem ? true : undefined}
              />
              <span aria-hidden className="text-ink-2">
                –
              </span>
              <input
                type="time"
                step={900}
                aria-label={`${name} closes${ranges.length > 1 ? ` (${i + 1})` : ""}`}
                value={toInput(r.end)}
                onChange={(e) => update(i, "end", e.target.value)}
                className={cn(controlClass, "w-28 tabular sm:w-32")}
                aria-invalid={problem ? true : undefined}
              />
              {ranges.length > 1 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onChange(ranges.filter((_, j) => j !== i))}
                  aria-label={`Remove ${name} hours ${formatTime(r.start)}–${formatTime(r.end)}`}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          ))
        )}

        {open &&
        ranges.length < MAX_RANGES &&
        ranges[0].end - ranges[0].start >= 180 ? (
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              // Split the day around its middle with an hour's break.
              const { start, end } = ranges[0];
              const middle = Math.round((start + end) / 2 / 15) * 15;
              onChange([
                { start, end: middle - 30 },
                { start: middle + 30, end },
              ]);
            }}
          >
            Add a break
          </Button>
        ) : null}

        {problem ? (
          <p id={`${id}-problem`} className="text-xs text-clay">
            {problem}
          </p>
        ) : null}
      </div>
    </li>
  );
}
