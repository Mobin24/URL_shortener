import { randomBytes } from "node:crypto";
import pg from "pg";
import { applyMigrations } from "../../src/server/db/migrations.ts";

async function runAsAdmin(
  statement: string,
  connectionString = adminUrl(),
): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

function adminUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Tests need DATABASE_URL. Copy .env.example to .env.");
  }
  return url;
}

/** Creates a migrated database that only the calling test file uses. */
export async function createTestDatabase() {
  const name = `test_${randomBytes(8).toString("hex")}`;
  await runAsAdmin(`create database ${name}`);
  // Far from UTC, so a query that depends on the server's time zone fails.
  await runAsAdmin(`alter database ${name} set timezone to 'Pacific/Auckland'`);

  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  await applyMigrations(url.href);

  return {
    url: url.href,
    run: (statement: string) => runAsAdmin(statement, url.href),
    /** Ends every open connection, as a PostgreSQL restart would. */
    disconnectClients: () =>
      runAsAdmin(
        `select pg_terminate_backend(pid) from pg_stat_activity where datname = '${name}'`,
      ),
    drop: () => runAsAdmin(`drop database ${name} with (force)`),
  };
}
