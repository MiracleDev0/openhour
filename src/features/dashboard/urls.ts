/** A search-param value from a page's props, if it's a single string. */
export const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

/** A real "YYYY-MM-DD", or null. */
export function plainDateParam(value: string | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value)
    ? value
    : null;
}

/**
 * `path` with the current filters, some changed: undefined or "" removes a
 * key. Keeps links on a filtered list from losing the other filters.
 */
export function hrefWith(
  path: string,
  current: Record<string, string | undefined>,
  changes: Record<string, string | undefined> = {},
) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...changes }))
    if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
