import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startTestApp } from "./support/app.ts";

const PAGE = "<!doctype html><title>Built page</title>";

let context: Awaited<ReturnType<typeof startTestApp>>;
let webDir: string;
let app: FastifyInstance;

beforeAll(async () => {
  context = await startTestApp();
  webDir = await mkdtemp(join(tmpdir(), "web-"));
  await mkdir(join(webDir, "assets"));
  await writeFile(join(webDir, "index.html"), PAGE);
  await writeFile(join(webDir, "assets", "index-abc123.js"), "let a = 1;");
  app = context.build({ webDir });
});

afterAll(async () => {
  await context?.close();
  await rm(webDir, { recursive: true });
});

test.each(["/app/", "/app/login", "/app/links/12"])(
  "%s serves the page, always fresh",
  async (url) => {
    const response = await app.inject(url);
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(PAGE);
    expect(response.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-cache");
  },
);

test("built files can be cached for good", async () => {
  const response = await app.inject("/app/assets/index-abc123.js");
  expect(response.body).toBe("let a = 1;");
  expect(response.headers["content-type"]).toBe(
    "text/javascript; charset=utf-8",
  );
  expect(response.headers["cache-control"]).toBe(
    "public, max-age=31536000, immutable",
  );
});

test("a missing built file is a 404, not the page", async () => {
  const response = await app.inject("/app/assets/index-old.js");
  expect(response.statusCode).toBe(404);
});

test.each([
  "/app/../package.json",
  "/app/%2e%2e/package.json",
  "/app/assets/..%2f..%2fpackage.json",
])("%s cannot reach files outside the build", async (url) => {
  expect((await app.inject(url)).body).not.toContain("dependencies");
});

test.each(["/", "/app"])("%s leads to the web UI", async (url) => {
  const response = await app.inject(url);
  expect(response.statusCode).toBe(302);
  expect(response.headers.location).toBe("/app/");
});

test("pages may only load and send data to their own origin", async () => {
  const { headers } = await app.inject("/app/");
  const policy = String(headers["content-security-policy"]).split("; ");
  expect(policy).toEqual(
    expect.arrayContaining([
      "default-src 'none'",
      "script-src 'self'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
    ]),
  );
  expect(headers["content-security-policy"]).not.toContain("unsafe");
  expect(headers["referrer-policy"]).toBe("same-origin");
});

test("no response may have its type guessed", async () => {
  for (const url of ["/app/", "/healthz", "/nothere", "/api/auth/me"]) {
    const { headers } = await app.inject(url);
    expect(headers["x-content-type-options"]).toBe("nosniff");
  }
});

test("without a build, the API works and the web UI says what to do", async () => {
  const bare = context.build({ webDir: join(webDir, "missing") });
  expect((await bare.inject("/healthz")).statusCode).toBe(200);
  const page = await bare.inject("/app/");
  expect(page.statusCode).toBe(404);
  expect(page.json().message).toContain("pnpm build");
});
