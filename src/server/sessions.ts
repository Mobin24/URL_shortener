import { hash, randomBytes } from "node:crypto";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Database } from "./db/client.ts";
import { sessions, users } from "./db/schema.ts";
import { HttpError } from "./errors.ts";

const COOKIE = "session";
const LIFETIME_DAYS = 30;

export type User = { id: number; email: string };

declare module "fastify" {
  interface FastifyRequest {
    /** Set by requireUser. Read it through currentUser. */
    user: User | null;
  }
}

// The token is 256 random bits, so a fast hash is enough.
const hashToken = (token: string) => hash("sha256", token);

export async function startSession(
  db: Database,
  reply: FastifyReply,
  userId: number,
  { secure }: { secure: boolean },
): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt: sql`now() + make_interval(days => ${LIFETIME_DAYS})`,
  });
  reply.setCookie(COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: LIFETIME_DAYS * 24 * 60 * 60,
  });
}

export async function endSession(
  db: Database,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const token = request.cookies[COOKIE];
  if (token) {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  reply.clearCookie(COOKIE, { path: "/" });
}

export async function removeExpiredSessions(
  db: Database,
  userId: number,
): Promise<void> {
  await db
    .delete(sessions)
    .where(
      and(eq(sessions.userId, userId), lte(sessions.expiresAt, sql`now()`)),
    );
}

/** An onRequest hook that answers 401 unless the request has a live session. */
export function requireUser(db: Database) {
  return async (request: FastifyRequest): Promise<void> => {
    const token = request.cookies[COOKIE];
    if (token) {
      const [user] = await db
        .select({ id: users.id, email: users.email })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(
          and(
            eq(sessions.tokenHash, hashToken(token)),
            gt(sessions.expiresAt, sql`now()`),
          ),
        );
      if (user) {
        request.user = user;
        return;
      }
    }
    throw new HttpError(401, "Sign in first");
  };
}

export function currentUser(request: FastifyRequest): User {
  if (!request.user) throw new Error("This route is missing requireUser");
  return request.user;
}
