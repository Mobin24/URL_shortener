import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

export type Database = ReturnType<typeof createDatabase>;

/** Connects on first use, so this succeeds even while PostgreSQL is down. */
export function createDatabase(databaseUrl: string) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    // Also gives up when the server has gone silent and cannot time out itself.
    query_timeout: 8000,
  });
  return drizzle({ client: pool });
}
