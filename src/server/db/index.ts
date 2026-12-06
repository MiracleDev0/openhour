import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

// One pool per server instance (reused across hot reloads in dev). On Vercel,
// DATABASE_URL is Neon's pooled connection string, so each function keeps few
// connections. A Pool doesn't connect until the first query, so builds need no database.
const globalForDb = globalThis as unknown as { pool?: Pool };

const pool = (globalForDb.pool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
}));

export const db: Database = drizzle({ client: pool, schema });
