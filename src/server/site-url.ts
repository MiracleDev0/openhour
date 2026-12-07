// The site's own address, for links that leave the site (emails, Paystack).
// BETTER_AUTH_URL in production; Vercel preview deploys use their own URL.
export const siteUrl =
  process.env.BETTER_AUTH_URL ??
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3000");

export const absoluteUrl = (path: string) => new URL(path, siteUrl).toString();
