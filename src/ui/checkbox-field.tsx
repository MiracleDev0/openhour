import { useId, type ComponentProps } from "react";

/**
 * A checkbox with a short label and a longer description. The description is
 * linked with aria-describedby so it isn't read as part of the name.
 */
export function CheckboxField({
  label,
  description,
  ...props
}: Omit<ComponentProps<"input">, "type"> & {
  label: string;
  description?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        {...props}
        id={id}
        type="checkbox"
        aria-describedby={description ? `${id}-description` : undefined}
        className="mt-1 size-4 shrink-0 cursor-pointer accent-ledger"
      />
      <div>
        <label htmlFor={id} className="cursor-pointer font-medium">
          {label}
        </label>
        {description ? (
          <p id={`${id}-description`} className="text-xs text-ink-2">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
