import { afterAll, beforeAll, expect, test } from "vitest";
import { startTestApp } from "./support/app.ts";

let context: Awaited<ReturnType<typeof startTestApp>>;

beforeAll(async () => {
  context = await startTestApp();
});

afterAll(() => context?.close());

test("readiness follows the database down and back up", async () => {
  const { app, proxy } = context;
  expect((await app.inject("/readyz")).statusCode).toBe(200);

  await proxy.stop();
  const down = await app.inject("/readyz");
  expect(down.statusCode).toBe(503);
  expect(down.json()).toEqual({ status: "unavailable" });

  await proxy.start();
  expect((await app.inject("/readyz")).statusCode).toBe(200);
});

test("liveness does not depend on the database", async () => {
  const { app, proxy } = context;
  await proxy.stop();
  try {
    expect((await app.inject("/healthz")).statusCode).toBe(200);
  } finally {
    await proxy.start();
  }
});
