import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createTestDatabase } from "./support/database.ts";
import { runEntryPoint } from "./support/process.ts";

const UNREACHABLE = "postgres://shortener:s3cret-pw@127.0.0.1:1/shortener";

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
const running: ReturnType<typeof runEntryPoint>[] = [];

beforeAll(async () => {
  testDatabase = await createTestDatabase();
});

afterEach(() => {
  for (const { child } of running.splice(0)) child.kill("SIGKILL");
});

afterAll(async () => {
  await testDatabase?.drop();
});

function run(file: string, env: Record<string, string>) {
  const entry = runEntryPoint(file, env);
  running.push(entry);
  return entry;
}

async function startServer(env: Record<string, string> = {}) {
  const server = run("index.ts", {
    DATABASE_URL: testDatabase.url,
    PORT: "0",
    ...env,
  });
  const origin = await vi.waitFor(
    () => {
      const match = server.output().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (!match) throw new Error(`Not listening yet: ${server.output()}`);
      return match[0];
    },
    { timeout: 5000 },
  );
  return { ...server, origin };
}

test("SIGTERM closes the server and its database pool, then exits cleanly", async () => {
  const server = await startServer();
  expect((await fetch(`${server.origin}/readyz`)).status).toBe(200);

  const signalled = Date.now();
  server.child.kill("SIGTERM");

  expect(await server.exitCode()).toBe(0);
  // An unclosed pool would keep the process alive for its 10 s idle timeout.
  expect(Date.now() - signalled).toBeLessThan(4000);
});

test("the server starts while the database is down", async () => {
  const server = await startServer({ DATABASE_URL: UNREACHABLE });
  expect((await fetch(`${server.origin}/readyz`)).status).toBe(503);
  expect(server.output()).not.toContain("s3cret-pw");
});

test("the server survives losing an idle database connection", async () => {
  const server = await startServer();
  expect((await fetch(`${server.origin}/readyz`)).status).toBe(200);

  await testDatabase.disconnectClients();
  await vi.waitFor(() =>
    expect(server.output()).toContain("lost an idle database connection"),
  );

  expect((await fetch(`${server.origin}/readyz`)).status).toBe(200);
});

test("the regular health check does not fill the log", async () => {
  const server = await startServer();
  await fetch(`${server.origin}/readyz`);
  await fetch(`${server.origin}/nothere`);
  await vi.waitFor(() => expect(server.output()).toContain("/nothere"));
  expect(server.output()).not.toContain("/readyz");
});

test("request logs leave out the client address", async () => {
  const server = await startServer({ TRUST_PROXY: "true" });
  await fetch(`${server.origin}/healthz`, {
    headers: { "x-forwarded-for": "203.0.113.7" },
  });

  await vi.waitFor(() => expect(server.output()).toContain("/healthz"));
  await vi.waitFor(() =>
    expect(server.output()).toContain("request completed"),
  );
  expect(server.output()).not.toContain("203.0.113.7");
  expect(server.output()).not.toContain("remoteAddress");
});

test("a failed query is logged without the user's data", async () => {
  const server = await startServer();
  // PostgreSQL puts the whole rejected row in this error's detail.
  await testDatabase.run(
    "alter table users add constraint reject_all check (false)",
  );
  const response = await fetch(`${server.origin}/api/auth/signup`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3010",
    },
    body: JSON.stringify({
      email: "private@example.com",
      password: "s3cret-pw-long",
    }),
  });
  await testDatabase.run("alter table users drop constraint reject_all");

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({
    statusCode: 500,
    error: "Internal Server Error",
    message: "Something went wrong",
  });
  await vi.waitFor(() => expect(server.output()).toContain("reject_all"));
  expect(server.output()).not.toContain("private@example.com");
  expect(server.output()).not.toContain("s3cret-pw-long");
  expect(server.output()).not.toContain("scrypt$");
});

test("a failed click write breaks nothing and logs no visitor data", async () => {
  const server = await startServer();
  await testDatabase.run(`
    with owner as (
      insert into users (email, password_hash) values ('o@example.com', 'x')
      returning id
    )
    insert into links (user_id, code, target_url)
    select id, 'unlucky', 'https://example.com/' from owner;
    alter table clicks add constraint reject_clicks check (false);
  `);

  const visit = await fetch(`${server.origin}/unlucky`, {
    redirect: "manual",
    headers: {
      referer: "https://private-site.example/secret-page",
      "user-agent": "VerySpecificAgent/1.0",
    },
  });
  expect(visit.status).toBe(302);

  await vi.waitFor(() => expect(server.output()).toContain("reject_clicks"));
  expect(server.output()).not.toMatch(/private-site|secret-page/);
  expect(server.output()).not.toContain("VerySpecificAgent");
  expect((await fetch(`${server.origin}/readyz`)).status).toBe(200);
});

test.each([
  ["DATABASE_URL", {}],
  ["DATABASE_URL", { DATABASE_URL: "mysql://u:s3cret-pw@localhost/x" }],
  ["PORT", { DATABASE_URL: UNREACHABLE, PORT: "70000" }],
  ["PORT", { DATABASE_URL: UNREACHABLE, PORT: "30x" }],
  ["TRUST_PROXY", { DATABASE_URL: UNREACHABLE, TRUST_PROXY: "yes" }],
  ["ALLOW_SIGNUP", { DATABASE_URL: UNREACHABLE, ALLOW_SIGNUP: "no" }],
  ["BASE_URL", { DATABASE_URL: UNREACHABLE, BASE_URL: "localhost:3010" }],
  ["BASE_URL", { DATABASE_URL: UNREACHABLE, BASE_URL: "http://a.test/s" }],
  ["LOG_LEVEL", { DATABASE_URL: UNREACHABLE, LOG_LEVEL: "loud" }],
])("a bad %s stops startup and is named: %o", async (name, env) => {
  const server = run("index.ts", env as Record<string, string>);
  expect(await server.exitCode()).toBe(1);
  expect(server.output()).toContain(name);
  expect(server.output()).not.toContain("s3cret-pw");
});

test("migrate exits with 0 once migrations are applied", async () => {
  const migrate = run("migrate.ts", { DATABASE_URL: testDatabase.url });
  expect(await migrate.exitCode()).toBe(0);
});

test("migrate exits with a failure when the database is unreachable", async () => {
  const migrate = run("migrate.ts", { DATABASE_URL: UNREACHABLE });
  expect(await migrate.exitCode()).toBe(1);
  expect(migrate.output()).toContain("Migration failed");
  expect(migrate.output()).not.toContain("s3cret-pw");
});
