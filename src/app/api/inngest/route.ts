// Inngest calls this to run background jobs. The signing key
// (INNGEST_SIGNING_KEY, set by the Vercel integration) proves a call came
// from Inngest.
import { serve } from "inngest/next";
import { inngest } from "@/server/jobs/client";
import { functions } from "@/server/jobs/expire-hold";

export const { GET, POST, PUT } = serve({ client: inngest, functions });
