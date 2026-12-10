import { groupHours, isOpenAnyDay, type WeeklyHours } from "@/core/hours";
import { cn } from "@/lib/cn";

/**
 * The week's hours as a small two-column list: days on the left, times lined
 * up on the right, one group of days per line.
 */
export function HoursList({
  hours,
  className,
}: {
  hours: WeeklyHours;
  className?: string;
}) {
  if (!isOpenAnyDay(hours))
    return <p className={cn("text-sm", className)}>Closed every day</p>;
  return (
    <dl
      className={cn(
        "grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1 text-sm",
        className,
      )}
    >
      {groupHours(hours).map((g) => (
        <div key={g.days} className="contents">
          <dt className="text-ink-2">{g.days}</dt>
          <dd className={cn("tabular", g.times ? "text-ink" : "text-ink-2")}>
            {g.times ?? "Closed"}
          </dd>
        </div>
      ))}
    </dl>
  );
}
