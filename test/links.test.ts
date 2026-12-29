import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BASE_URL, startTestApp } from "./support/app.ts";
import { signUp } from "./support/client.ts";

const TARGET = "https://example.com/page?a=1#part";

let context: Awaited<ReturnType<typeof startTestApp>>;
let app: FastifyInstance;
let user: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  context = await startTestApp();
  app = context.app;
  user = await signUp(app);
});

afterAll(() => context?.close());

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

async function createLink(body: object = {}, as = user) {
  const response = await as("POST", "/api/links", {
    targetUrl: TARGET,
    ...body,
  });
  if (response.statusCode !== 201) throw new Error(response.body);
  return response.json();
}

const expire = (id: number) =>
  context.query(
    "update links set expires_at = now() - interval '1 second' where id = $1",
    [id],
  );

test("a created link redirects anyone, without being cached", async () => {
  const link = await createLink();
  expect(link).toEqual({
    id: expect.any(Number),
    code: expect.stringMatching(/^[0-9A-Za-z]{7}$/),
    shortUrl: `${BASE_URL}/${link.code}`,
    targetUrl: TARGET,
    createdAt: expect.any(String),
    expiresAt: null,
  });

  const visit = await app.inject(`/${link.code}`);
  expect(visit.statusCode).toBe(302);
  expect(visit.headers.location).toBe(TARGET);
  expect(visit.headers["cache-control"]).toBe("no-store");
});

test("an alias works exactly as typed", async () => {
  await createLink({ alias: "My_Link-1" });
  expect((await app.inject("/My_Link-1")).statusCode).toBe(302);
  expect((await app.inject("/my_link-1")).statusCode).toBe(404);
});

test.each([
  ["too short", "ab"],
  ["too long", "a".repeat(33)],
  ["with a slash", "a/bc"],
  ["with a dot", "a.bc"],
  ["reserved", "admin"],
  ["reserved in another case", "HealthZ"],
])("an alias that is %s is rejected", async (_name, alias) => {
  const response = await user("POST", "/api/links", {
    targetUrl: TARGET,
    alias,
  });
  expect(response.statusCode).toBe(400);
});

test("a taken alias is a conflict, even after its link is deleted", async () => {
  const link = await createLink({ alias: "taken" });
  const body = { targetUrl: "https://attacker.example/", alias: "taken" };
  const other = await signUp(app);

  expect((await other("POST", "/api/links", body)).statusCode).toBe(409);
  await user("DELETE", `/api/links/${link.id}`);
  expect((await other("POST", "/api/links", body)).statusCode).toBe(409);
  expect((await user("POST", "/api/links", body)).statusCode).toBe(409);
});

test("two simultaneous requests for one alias create one link", async () => {
  const body = { targetUrl: TARGET, alias: "race" };
  const responses = await Promise.all([
    user("POST", "/api/links", body),
    user("POST", "/api/links", body),
  ]);
  expect(responses.map((r) => r.statusCode).sort()).toEqual([201, 409]);
});

test.each([
  ["javascript:", "javascript:alert(1)"],
  ["javascript: hidden by a newline", "java\nscript:alert(1)"],
  ["data:", "data:text/html,hi"],
  ["ftp:", "ftp://example.com/file"],
  ["relative", "/just/a/path"],
  ["our own host", `${BASE_URL}/abc`],
  ["our own host over https", "https://localhost:3010/abc"],
  ["our own host in capitals", "http://LOCALHOST:3010/abc"],
  ["our own host with a trailing dot", "http://localhost.:3010/abc"],
  ["too long", `https://example.com/${"a".repeat(2048)}`],
  ["too long once encoded", `https://example.com/${"é".repeat(1000)}`],
])("a target URL is rejected: %s", async (_name, targetUrl) => {
  const link = await createLink();
  const created = await user("POST", "/api/links", { targetUrl });
  expect(created.statusCode).toBe(400);
  const edited = await user("PATCH", `/api/links/${link.id}`, { targetUrl });
  expect(edited.statusCode).toBe(400);
});

test("a target with line breaks cannot add response headers", async () => {
  const link = await createLink({
    targetUrl: "https://example.com/a\r\nset-cookie: x=1",
  });
  const visit = await app.inject(`/${link.code}`);
  expect(visit.statusCode).toBe(302);
  expect(visit.headers).not.toHaveProperty("set-cookie");
});

test("another port on our host is a different site", async () => {
  const link = await createLink({ targetUrl: "http://localhost:8080/" });
  expect(link.targetUrl).toBe("http://localhost:8080/");
});

test("an expired link is gone until its expiry is moved", async () => {
  const link = await createLink({ expiresAt: inAnHour() });
  expect((await app.inject(`/${link.code}`)).statusCode).toBe(302);

  await expire(link.id);
  const gone = await app.inject(`/${link.code}`);
  expect(gone.statusCode).toBe(410);
  // 410 is cacheable by default, which would outlive the change below.
  expect(gone.headers["cache-control"]).toBe("no-store");

  await user("PATCH", `/api/links/${link.id}`, { expiresAt: inAnHour() });
  expect((await app.inject(`/${link.code}`)).statusCode).toBe(302);
});

test.each([
  ["in the past", "2020-01-01T00:00:00Z"],
  ["without a time zone", "2999-01-01T00:00:00"],
  ["not a date", "tomorrow"],
  ["on a leap second", "2999-12-31T23:59:60Z"],
])("an expiry %s is rejected", async (_name, expiresAt) => {
  const response = await user("POST", "/api/links", {
    targetUrl: TARGET,
    expiresAt,
  });
  expect(response.statusCode).toBe(400);
});

test("an edit changes only what it names, and never the code", async () => {
  const expiresAt = inAnHour();
  const link = await createLink({ expiresAt });

  const moved = await user("PATCH", `/api/links/${link.id}`, {
    targetUrl: "https://example.org/new",
    code: "hijack",
  });
  expect(moved.statusCode).toBe(200);
  expect(moved.json()).toEqual({
    ...link,
    targetUrl: "https://example.org/new",
  });
  expect((await app.inject(`/${link.code}`)).headers.location).toBe(
    "https://example.org/new",
  );

  const kept = await user("PATCH", `/api/links/${link.id}`, {
    expiresAt: null,
  });
  expect(kept.json()).toEqual({ ...moved.json(), expiresAt: null });
});

test("an edit with nothing to change is rejected", async () => {
  const link = await createLink();
  for (const body of [{}, { code: "other" }]) {
    const response = await user("PATCH", `/api/links/${link.id}`, body);
    expect(response.statusCode).toBe(400);
  }
});

test("a deleted link is gone for visitors and for its owner", async () => {
  const link = await createLink();
  const url = `/api/links/${link.id}`;
  expect((await user("DELETE", url)).statusCode).toBe(204);

  expect((await app.inject(`/${link.code}`)).statusCode).toBe(410);
  expect((await user("DELETE", url)).statusCode).toBe(404);
  const edit = await user("PATCH", url, { targetUrl: TARGET });
  expect(edit.statusCode).toBe(404);
  const { links } = (await user("GET", "/api/links")).json();
  expect(links).not.toContainEqual(expect.objectContaining({ id: link.id }));
});

test("someone else's link looks like it does not exist", async () => {
  const link = await createLink();
  const other = await signUp(app);
  const url = `/api/links/${link.id}`;

  const edit = await other("PATCH", url, {
    targetUrl: "https://attacker.example/",
  });
  expect(edit.statusCode).toBe(404);
  expect((await other("DELETE", url)).statusCode).toBe(404);
  expect((await other("GET", "/api/links")).json()).toEqual({
    links: [],
    next: null,
  });
  expect((await app.inject(`/${link.code}`)).headers.location).toBe(TARGET);
});

test("the list pages through links, newest first", async () => {
  const owner = await signUp(app);
  const ids: number[] = [];
  for (let i = 0; i < 5; i++) ids.push((await createLink({}, owner)).id);
  ids.reverse();

  const pages: number[][] = [];
  let next: number | null = null;
  do {
    const before: string = next === null ? "" : `&before=${next}`;
    const page = (await owner("GET", `/api/links?limit=2${before}`)).json();
    pages.push(page.links.map(({ id }: { id: number }) => id));
    next = page.next;
  } while (next !== null);

  expect(pages).toEqual([ids.slice(0, 2), ids.slice(2, 4), ids.slice(4)]);
});

test("a full last page does not promise another", async () => {
  const owner = await signUp(app);
  await createLink({}, owner);
  await createLink({}, owner);
  const page = (await owner("GET", "/api/links?limit=2")).json();
  expect(page.links).toHaveLength(2);
  expect(page.next).toBeNull();
});

test("managing links needs a session", async () => {
  const headers = { origin: BASE_URL };
  for (const [method, url] of [
    ["POST", "/api/links"],
    ["GET", "/api/links"],
    ["PATCH", "/api/links/1"],
    ["DELETE", "/api/links/1"],
  ] as const) {
    expect((await app.inject({ method, url, headers })).statusCode).toBe(401);
  }
});

test.each(["0", "-1", "abc", "99999999999999999999"])(
  "link id %s is a bad request",
  async (id) => {
    expect((await user("DELETE", `/api/links/${id}`)).statusCode).toBe(400);
  },
);

test.each(["/nothere", "/%00", "/favicon.ico", "/api", "/caf%C3%A9"])(
  "%s is not a link",
  async (url) => {
    expect((await app.inject(url)).statusCode).toBe(404);
  },
);

test("short links do not shadow the app's own routes", async () => {
  expect((await app.inject("/healthz")).json()).toEqual({ status: "ok" });
});

test("creating links is rate-limited", async () => {
  const eager = await signUp(app);
  for (let i = 0; i < 100; i++) {
    expect((await eager("POST", "/api/links", {})).statusCode).toBe(400);
  }
  expect((await eager("POST", "/api/links", {})).statusCode).toBe(429);
  expect((await eager("GET", "/api/links")).statusCode).toBe(200);
});
