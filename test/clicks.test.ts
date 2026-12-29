import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { startTestApp } from "./support/app.ts";
import { signUp } from "./support/client.ts";

const FIREFOX =
  "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0";

let context: Awaited<ReturnType<typeof startTestApp>>;
let app: FastifyInstance;
let user: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  context = await startTestApp();
  app = context.app;
  user = await signUp(app);
});

afterAll(() => context?.close());

async function createLink(
  as = user,
): Promise<{ id: number; code: string; targetUrl: string }> {
  const response = await as("POST", "/api/links", {
    targetUrl: "https://example.com/",
  });
  return response.json();
}

const stats = async (id: number, query = "") =>
  (await user("GET", `/api/links/${id}/stats${query}`)).json();

const storedClicks = (id: number) =>
  context.query(
    "select referrer_host, browser from clicks where link_id = $1",
    [id],
  );

/** Visits once through an app that is then closed, so every write is done. */
async function visitAndClose(
  code: string,
  headers: Record<string, string> = {},
  method: "GET" | "HEAD" = "GET",
) {
  const visited = context.build();
  const response = await visited.inject({ method, url: `/${code}`, headers });
  await visited.close();
  return response;
}

const utcDay = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

test("three visits show as three clicks", async () => {
  const link = await createLink();
  for (let i = 0; i < 3; i++) {
    const visit = await app.inject({
      url: `/${link.code}`,
      headers: {
        "user-agent": FIREFOX,
        referer: "https://News.Example.com:8443/story?reader=someone",
      },
    });
    expect(visit.statusCode).toBe(302);
  }

  await vi.waitFor(async () =>
    expect(await stats(link.id, "?days=2")).toEqual({
      link,
      clicks: 3,
      days: [
        { date: utcDay(1), clicks: 0 },
        { date: utcDay(0), clicks: 3 },
      ],
      referrers: [{ host: "news.example.com", clicks: 3 }],
      browsers: [{ browser: "Firefox", clicks: 3 }],
    }),
  );
});

test.each([
  ["no referrer", undefined],
  ["a malformed referrer", "not a url"],
  ["an app instead of a site", "android-app://com.example.reader/"],
  ["an IPv4 address", "http://203.0.113.9/page"],
  ["an IPv6 address", "http://[2001:db8::1]/page"],
])("%s is stored as no referrer", async (_name, referer) => {
  const link = await createLink();
  await visitAndClose(link.code, { ...(referer && { referer }) });
  expect(await storedClicks(link.id)).toEqual([
    expect.objectContaining({ referrer_host: null }),
  ]);
});

test("HEAD requests and visits that do not redirect are not clicks", async () => {
  const link = await createLink();
  expect((await visitAndClose(link.code, {}, "HEAD")).statusCode).toBe(302);
  await user("DELETE", `/api/links/${link.id}`);
  expect((await visitAndClose(link.code)).statusCode).toBe(410);
  expect(await storedClicks(link.id)).toEqual([]);
});

test("a redirect does not wait for its click, but shutdown does", async () => {
  const link = await createLink();
  const stopping = context.build();
  const unlock = await context.lock("clicks");

  const visit = await stopping.inject(`/${link.code}`);
  expect(visit.statusCode).toBe(302);

  let closed = false;
  const closing = stopping.close().then(() => {
    closed = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(closed).toBe(false);

  await unlock();
  await closing;
  expect(await storedClicks(link.id)).toHaveLength(1);
});

test("days are split at midnight UTC and limited to the period", async () => {
  const link = await createLink();
  await context.query(
    `insert into clicks (link_id, clicked_at, browser)
     select $1, at::timestamptz, 'other' from unnest($2::text[]) as at`,
    [
      link.id,
      [
        `${utcDay(3)}T23:59:59.999Z`,
        `${utcDay(2)}T00:00:00Z`,
        `${utcDay(1)}T23:59:59.999Z`,
        `${utcDay(0)}T00:00:00Z`,
      ],
    ],
  );
  const result = await stats(link.id, "?days=3");
  expect(result.days).toEqual([
    { date: utcDay(2), clicks: 1 },
    { date: utcDay(1), clicks: 1 },
    { date: utcDay(0), clicks: 1 },
  ]);
  expect(result.clicks).toBe(3);
  expect(result.browsers).toEqual([{ browser: "other", clicks: 3 }]);
});

test("a link without clicks has 30 empty days", async () => {
  const link = await createLink();
  const result = await stats(link.id);
  expect(result).toMatchObject({ clicks: 0, referrers: [], browsers: [] });
  expect(result.days).toHaveLength(30);
  expect(result.days[0]).toEqual({ date: utcDay(29), clicks: 0 });
  expect(result.days[29]).toEqual({ date: utcDay(0), clicks: 0 });
});

test("referrers are the ten most common, busiest first", async () => {
  const link = await createLink();
  await context.query(
    `insert into clicks (link_id, referrer_host, browser)
     select $1, 'site-' || lpad(site::text, 2, '0'), 'other'
     from generate_series(1, 12) as site, generate_series(1, site)`,
    [link.id],
  );
  const { referrers } = await stats(link.id);
  expect(referrers).toHaveLength(10);
  expect(referrers[0]).toEqual({ host: "site-12", clicks: 12 });
  expect(referrers[9]).toEqual({ host: "site-03", clicks: 3 });
});

test.each(["0", "366", "x"])("stats reject days=%s", async (days) => {
  const link = await createLink();
  const response = await user(
    "GET",
    `/api/links/${link.id}/stats?days=${days}`,
  );
  expect(response.statusCode).toBe(400);
});

test("stats are only for the owner of a link that still exists", async () => {
  const link = await createLink();
  const url = `/api/links/${link.id}/stats`;
  const other = await signUp(app);
  expect((await other("GET", url)).statusCode).toBe(404);
  expect((await app.inject(url)).statusCode).toBe(401);

  await user("DELETE", `/api/links/${link.id}`);
  expect((await user("GET", url)).statusCode).toBe(404);
});

test("the link list shows each link's total clicks", async () => {
  const owner = await signUp(app);
  const first = await createLink(owner);
  const second = await createLink(owner);
  await context.query(
    `insert into clicks (link_id, clicked_at, browser)
     select $1, now() - interval '400 days', 'other' from generate_series(1, 2)`,
    [first.id],
  );
  const { links } = (await owner("GET", "/api/links")).json();
  expect(
    links.map(({ id, clicks }: { id: number; clicks: number }) => [id, clicks]),
  ).toEqual([
    [second.id, 0],
    [first.id, 2],
  ]);
});
