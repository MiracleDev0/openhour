import "server-only";
import { eq } from "drizzle-orm";
import { permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/server/db";
import { organization, previousSlug } from "@/server/db/schema";

/**
 * Called when no business has this link. If a business used to, send the
 * visitor to the same page on its current link, query string and all, so a
 * time chosen in an old email or a shared /old-name/book/… still works. A
 * permanent redirect also tells search engines to use the new link.
 */
export async function redirectIfMoved(
  slug: string,
  rest = "",
  query?: Record<string, string | string[] | undefined>,
) {
  // Only ever answered per request, never built ahead.
  await connection();
  const [row] = await db
    .select({ slug: organization.slug })
    .from(previousSlug)
    .innerJoin(organization, eq(organization.id, previousSlug.businessId))
    .where(eq(previousSlug.slug, slug.toLowerCase()))
    .limit(1);
  if (!row) return;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {}))
    for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v])
      q.append(k, one);
  const s = q.toString();
  permanentRedirect(`/${row.slug}${rest}${s ? `?${s}` : ""}`);
}
