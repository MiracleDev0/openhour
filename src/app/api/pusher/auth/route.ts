// Pusher asks here before letting a browser listen to a private channel.
// Only signed-in members of a business get its dashboard channel; the
// business comes from the session, never from what the browser asks for.
import { getBusinessContext, isPaused } from "@/server/authz";
import { businessChannel, pusher } from "@/server/realtime";

export async function POST(request: Request) {
  const p = pusher();
  if (!p) return new Response("Live updates aren't set up", { status: 503 });

  const form = new URLSearchParams(await request.text());
  const socketId = form.get("socket_id") ?? "";
  const channel = form.get("channel_name") ?? "";
  if (!/^\d+\.\d+$/.test(socketId))
    return new Response("Bad request", { status: 400 });

  const ctx = await getBusinessContext();
  if (!ctx || !("businessId" in ctx) || isPaused(ctx))
    return new Response("Sign in first", { status: 403 });
  if (channel !== businessChannel(ctx.businessId))
    return new Response("Not your business", { status: 403 });

  return Response.json(p.authorizeChannel(socketId, channel));
}
