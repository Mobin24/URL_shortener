import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/server/app.ts";
import type { Config } from "../../src/server/config.ts";
import { createDatabase } from "../../src/server/db/client.ts";
import { createTestDatabase } from "./database.ts";
import { startDatabaseProxy } from "./database-proxy.ts";

export const BASE_URL = "http://localhost:3010";

/** The app on its own database, reached through a proxy tests can stop. */
export async function startTestApp() {
  const testDatabase = await createTestDatabase();
  const proxy = await startDatabaseProxy(testDatabase.url);
  const db = createDatabase(proxy.url);
  const apps: FastifyInstance[] = [];

  /** Another app on the same database, with some settings changed. */
  function build(overrides: Partial<Config> = {}): FastifyInstance {
    const app = buildApp(
      {
        baseUrl: BASE_URL,
        host: "127.0.0.1",
        port: 0,
        databaseUrl: proxy.url,
        allowSignup: true,
        trustProxy: false,
        logLevel: "silent",
        webDir: "/nonexistent",
        ...overrides,
      },
      db,
    );
    apps.push(app);
    return app;
  }

  return {
    app: build(),
    build,
    proxy,
    query: async (text: string, values: unknown[] = []) =>
      (await db.$client.query(text, values)).rows,
    /** Blocks all use of a table until the returned function is called. */
    async lock(table: string) {
      const client = await db.$client.connect();
      await client.query(`begin; lock table ${table}`);
      return async () => {
        await client.query("rollback");
        client.release();
      };
    },
    async close() {
      for (const app of apps) await app.close();
      await db.$client.end();
      await proxy.stop();
      await testDatabase.drop();
    },
  };
}
