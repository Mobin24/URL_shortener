import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildApp } from "../src/server/app.ts";
import { createDatabase, type Database } from "../src/server/db/client.ts";
import { createTestDatabase } from "./support/database.ts";
import { startDatabaseProxy } from "./support/database-proxy.ts";

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
let proxy: Awaited<ReturnType<typeof startDatabaseProxy>>;
let db: Database;
let app: FastifyInstance;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  proxy = await startDatabaseProxy(testDatabase.url);
  db = createDatabase(proxy.url);
  app = buildApp(
    {
      host: "127.0.0.1",
      port: 0,
      databaseUrl: proxy.url,
      trustProxy: false,
      logLevel: "silent",
    },
    db,
  );
});

afterAll(async () => {
  await app?.close();
  await db?.$client.end();
  await proxy?.stop();
  await testDatabase?.drop();
});

test("readiness follows the database down and back up", async () => {
  expect((await app.inject("/readyz")).statusCode).toBe(200);

  await proxy.stop();
  const down = await app.inject("/readyz");
  expect(down.statusCode).toBe(503);
  expect(down.json()).toEqual({ status: "unavailable" });

  await proxy.start();
  expect((await app.inject("/readyz")).statusCode).toBe(200);
});

test("liveness does not depend on the database", async () => {
  await proxy.stop();
  try {
    expect((await app.inject("/healthz")).statusCode).toBe(200);
  } finally {
    await proxy.start();
  }
});
