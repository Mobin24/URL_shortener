import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BASE_URL, startTestApp } from "./support/app.ts";

const PASSWORD = "correct horse battery";

let context: Awaited<ReturnType<typeof startTestApp>>;
let app: FastifyInstance;

beforeAll(async () => {
  context = await startTestApp();
  app = context.app;
});

afterAll(() => context?.close());

// Each caller gets its own address, so tests do not share rate limits.
let lastAddress = 0;
const newAddress = () => `10.0.0.${++lastAddress}`;

type Options = {
  target?: FastifyInstance;
  headers?: Record<string, string>;
  address?: string;
  cookie?: string;
};

function post(path: string, body?: object, options: Options = {}) {
  return (options.target ?? app).inject({
    method: "POST",
    url: `/api/auth/${path}`,
    remoteAddress: options.address ?? newAddress(),
    headers: {
      origin: BASE_URL,
      ...(options.cookie && { cookie: options.cookie }),
      ...options.headers,
    },
    ...(body && { payload: body }),
  });
}

const me = (cookie?: string) =>
  app.inject({
    url: "/api/auth/me",
    ...(cookie && { headers: { cookie } }),
  });

function sessionCookie(response: Awaited<ReturnType<typeof post>>) {
  const cookie = response.cookies.find(({ name }) => name === "session");
  if (!cookie?.value) throw new Error(`No session: ${response.body}`);
  return `session=${cookie.value}`;
}

async function signUp(email: string) {
  const response = await post("signup", { email, password: PASSWORD });
  expect(response.statusCode).toBe(200);
  return sessionCookie(response);
}

test("signup starts a session that logout ends for good", async () => {
  const signup = await post("signup", {
    email: "Flow@Example.com",
    password: PASSWORD,
  });
  expect(signup.statusCode).toBe(200);
  expect(signup.json()).toEqual({
    id: expect.any(Number),
    email: "flow@example.com",
  });

  const cookie = sessionCookie(signup);
  const signedIn = await me(cookie);
  expect(signedIn.statusCode).toBe(200);
  expect(signedIn.json()).toEqual(signup.json());

  const logout = await post("logout", undefined, { cookie });
  expect(logout.statusCode).toBe(200);
  expect(logout.cookies).toContainEqual(
    expect.objectContaining({ name: "session", value: "" }),
  );

  // The same cookie again, as if someone had copied it earlier.
  expect((await me(cookie)).statusCode).toBe(401);
});

test("logout leaves the user's other sessions alone", async () => {
  const first = await signUp("two-devices@example.com");
  const login = await post("login", {
    email: "two-devices@example.com",
    password: PASSWORD,
  });
  await post("logout", undefined, { cookie: first });
  expect((await me(sessionCookie(login))).statusCode).toBe(200);
});

test("me and logout need a valid session", async () => {
  expect((await me()).statusCode).toBe(401);
  expect((await me("session=not-a-real-token")).statusCode).toBe(401);
  expect((await post("logout")).statusCode).toBe(401);
});

test("the session cookie is protected, and Secure only over https", async () => {
  const attributes = {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  };
  const http = await post("signup", {
    email: "http@example.com",
    password: PASSWORD,
  });
  expect(http.cookies[0]).toMatchObject(attributes);
  expect(http.cookies[0]).not.toHaveProperty("secure");

  const https = await post(
    "login",
    { email: "http@example.com", password: PASSWORD },
    {
      target: context.build({ baseUrl: "https://sho.rt" }),
      headers: { origin: "https://sho.rt" },
    },
  );
  expect(https.cookies[0]).toMatchObject({ ...attributes, secure: true });
});

test("neither the password nor the session token is stored", async () => {
  const cookie = await signUp("stored@example.com");
  const rows = await context.query(
    `select * from users join sessions on sessions.user_id = users.id
     where email = 'stored@example.com'`,
  );
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(PASSWORD);
  expect(JSON.stringify(rows)).not.toContain(cookie.replace("session=", ""));
});

test("an email can sign up once, whatever its letter case", async () => {
  await signUp("taken@example.com");
  const again = await post("signup", {
    email: "TAKEN@example.com",
    password: PASSWORD,
  });
  expect(again.statusCode).toBe(409);
  expect(again.cookies).toEqual([]);
});

test("two simultaneous signups for one email create one account", async () => {
  const body = { email: "race@example.com", password: PASSWORD };
  const responses = await Promise.all([
    post("signup", body),
    post("signup", body),
  ]);
  expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
});

test.each([
  ["a 9-character password", { email: "a@example.com", password: "123456789" }],
  ["a malformed email", { email: "not-an-email", password: PASSWORD }],
  ["no password", { email: "a@example.com" }],
  [
    "an enormous password",
    { email: "a@example.com", password: "x".repeat(5000) },
  ],
])("signup rejects %s", async (_name, body) => {
  expect((await post("signup", body)).statusCode).toBe(400);
});

test("signup can be switched off without affecting login", async () => {
  await signUp("existing@example.com");
  const closed = context.build({ allowSignup: false });

  const signup = await post(
    "signup",
    { email: "late@example.com", password: PASSWORD },
    { target: closed },
  );
  expect(signup.statusCode).toBe(403);
  expect(
    await context.query("select 1 from users where email = $1", [
      "late@example.com",
    ]),
  ).toEqual([]);

  const login = await post(
    "login",
    { email: "existing@example.com", password: PASSWORD },
    { target: closed },
  );
  expect(login.statusCode).toBe(200);
});

test("login does not reveal whether an email has an account", async () => {
  await signUp("known@example.com");
  const attempt = async (email: string) => {
    const started = performance.now();
    const response = await post("login", { email, password: "wrong password" });
    return { response, ms: performance.now() - started };
  };
  const known = await attempt("known@example.com");
  const unknown = await attempt("unknown@example.com");

  expect(known.response.statusCode).toBe(401);
  expect(unknown.response.statusCode).toBe(401);
  expect(unknown.response.body).toBe(known.response.body);
  // Skipping the hash for an unknown email would be many times faster.
  expect(unknown.ms).toBeGreaterThan(known.ms / 3);
});

test("an expired session is refused, and removed at the next login", async () => {
  const cookie = await signUp("expired@example.com");
  await context.query(
    `update sessions set expires_at = now() - interval '1 second'
     from users where users.id = user_id and email = 'expired@example.com'`,
  );
  expect((await me(cookie)).statusCode).toBe(401);

  await post("login", { email: "expired@example.com", password: PASSWORD });
  const [row] = await context.query(
    `select count(*)::int as sessions from sessions
     join users on users.id = user_id where email = 'expired@example.com'`,
  );
  expect(row).toEqual({ sessions: 1 });
});

test.each([
  ["another site", { origin: "https://evil.example" }],
  ["an opaque origin", { origin: "null" }],
  ["a lookalike host", { origin: `${BASE_URL}.evil.example` }],
  ["an empty origin", { origin: "" }],
])("state changes from %s are refused", async (_name, headers) => {
  const email = `origin-${lastAddress}@example.com`;
  const cookie = await signUp(email);

  const login = await post("login", { email, password: PASSWORD }, { headers });
  expect(login.statusCode).toBe(403);
  expect(login.cookies).toEqual([]);

  const logout = await post("logout", undefined, { cookie, headers });
  expect(logout.statusCode).toBe(403);
  expect((await me(cookie)).statusCode).toBe(200);
});

test("a state change without an Origin header is refused", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "a@example.com", password: PASSWORD },
  });
  expect(response.statusCode).toBe(403);
});

// Malformed bodies count towards the limit but skip the slow password hash.
async function statuses(path: string, count: number, options: Options) {
  const codes: number[] = [];
  for (let i = 0; i < count; i++) {
    codes.push((await post(path, {}, options)).statusCode);
  }
  return codes;
}

test.each(["login", "signup"])(
  "%s allows 10 attempts per address",
  async (path) => {
    const address = newAddress();
    expect(await statuses(path, 10, { address })).toEqual(Array(10).fill(400));

    const blocked = await post(path, {}, { address });
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);

    expect((await post(path, {})).statusCode).toBe(400);
  },
);

test("a client behind a proxy cannot escape the limit by faking addresses", async () => {
  const target = context.build({ trustProxy: true });
  const address = newAddress();
  // The proxy appends the real client address after whatever the client sent.
  const from = (client: string, fake: number) =>
    post(
      "login",
      {},
      {
        target,
        address,
        headers: { "x-forwarded-for": `198.51.100.${fake}, ${client}` },
      },
    );

  for (let i = 0; i < 10; i++) {
    expect((await from("203.0.113.7", i)).statusCode).toBe(400);
  }
  expect((await from("203.0.113.7", 99)).statusCode).toBe(429);
  expect((await from("203.0.113.8", 99)).statusCode).toBe(400);
});

test("requests get 503 while the database is down, then work again", async () => {
  const cookie = await signUp("outage@example.com");
  const body = { email: "outage@example.com", password: PASSWORD };

  await context.proxy.stop();
  try {
    const login = await post("login", body);
    expect(login.statusCode).toBe(503);
    expect(login.body).not.toMatch(/select|ECONN|outage/i);
    expect((await me(cookie)).statusCode).toBe(503);
  } finally {
    await context.proxy.start();
  }

  expect((await post("login", body)).statusCode).toBe(200);
  expect((await me(cookie)).statusCode).toBe(200);
});
