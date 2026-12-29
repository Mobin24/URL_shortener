import type { FastifyInstance } from "fastify";
import { BASE_URL } from "./app.ts";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

let accounts = 0;

/** Creates an account and returns a function that sends requests as that user. */
export async function signUp(app: FastifyInstance) {
  accounts += 1;
  // Its own address, so tests do not share rate limits.
  const remoteAddress = `10.1.0.${accounts}`;
  const headers = { origin: BASE_URL };
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/signup",
    remoteAddress,
    headers,
    payload: {
      email: `user-${accounts}@example.com`,
      password: "correct horse battery",
    },
  });
  const token = response.cookies.find(({ name }) => name === "session")?.value;
  if (!token) throw new Error(`Signup failed: ${response.body}`);

  return (method: Method, url: string, payload?: object) =>
    app.inject({
      method,
      url,
      remoteAddress,
      headers: { ...headers, cookie: `session=${token}` },
      ...(payload && { payload }),
    });
}
