import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema> & { $client: Pool };

// One pool per server instance (reused across hot reloads in dev). On Vercel,
// DATABASE_URL is Neon's pooled connection string, so each function keeps few
// connections. A Pool doesn't connect until the first query, so builds need no database.
const globalForDb = globalThis as unknown as { pool?: Pool };

function createPool(): Pool {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10_000,
  });

  // When Neon suspends an idle compute it closes our idle connections. pg
  // reports that as an 'error' event on the pool, and an unhandled 'error'
  // event crashes the Node process, taking the next request down with it.
  // The pool drops the dead client and opens a new one on the next query.
  pool.on("error", (error) => {
    console.warn("Idle database connection closed:", error.message);
  });

  // On Vercel, close idle clients before the instance is suspended, so
  // connections aren't left half-open while it sleeps. No-op elsewhere.
  attachDatabasePool(pool);

  return pool;
}

const pool = (globalForDb.pool ??= createPool());

export const db: Database = drizzle({ client: pool, schema });
