// A business's booking link is /{slug}. Slugs come from the business name.

/** Paths the app uses itself, or might soon, so no business can take them. */
export const RESERVED_SLUGS = new Set([
  "about",
  "account",
  "admin",
  "api",
  "app",
  "book",
  "booking",
  "bookings",
  "calendar",
  "dashboard",
  "demo",
  "help",
  "invite",
  "login",
  "logout",
  "manage",
  "onboarding",
  "pricing",
  "privacy",
  "settings",
  "sign-in",
  "sign-out",
  "sign-up",
  "signin",
  "signup",
  "styleguide",
  "support",
  "terms",
]);

export const MAX_SLUG_LENGTH = 40;

/** "Ìfẹ́ Hair Studio" → "ife-hair-studio". */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // strip accents and tone marks
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
  return slug || "business";
}

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

/**
 * The first free slug from `base`, `base-2`, `base-3`… given the slugs already
 * taken. The database's unique constraint is still the final word.
 */
export function nextFreeSlug(base: string, taken: ReadonlySet<string>): string {
  const isFree = (s: string) => !taken.has(s) && !isReservedSlug(s);
  if (isFree(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate =
      base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, "") +
      suffix;
    if (isFree(candidate)) return candidate;
  }
}

export const MIN_SLUG_LENGTH = 3;

/**
 * A link the owner typed, tidied ("Gracey Hair" → "gracey-hair") and checked.
 * Says how to fix it when it can't be used.
 */
export function checkSlug(
  input: string,
): { ok: true; slug: string } | { ok: false; message: string } {
  const typed = input.trim().toLowerCase();
  if (!typed) return { ok: false, message: "Enter a link" };
  if (/[^a-z0-9\s_-]/.test(typed))
    return {
      ok: false,
      message: "Use letters, numbers and hyphens only, like gracey-hair",
    };
  const slug = typed.replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (slug.length < MIN_SLUG_LENGTH)
    return { ok: false, message: "Make it at least 3 characters" };
  if (slug.length > MAX_SLUG_LENGTH)
    return { ok: false, message: "Keep it under 40 characters" };
  if (isReservedSlug(slug))
    return { ok: false, message: "That link is used by OpenHour itself" };
  return { ok: true, slug };
}
