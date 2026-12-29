import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { Type } from "typebox";
import type { Config } from "../config.ts";
import type { Database } from "../db/client.ts";
import { users } from "../db/schema.ts";
import { HttpError } from "../errors.ts";
import { DECOY_HASH, hashPassword, verifyPassword } from "../lib/passwords.ts";
import {
  currentUser,
  endSession,
  removeExpiredSessions,
  requireUser,
  startSession,
} from "../sessions.ts";

const MAX_PASSWORD_LENGTH = 256;

const Email = Type.String({ format: "email", maxLength: 254 });
const Signup = Type.Object({
  email: Email,
  password: Type.String({ minLength: 10, maxLength: MAX_PASSWORD_LENGTH }),
});
const Login = Type.Object({
  email: Email,
  password: Type.String({ maxLength: MAX_PASSWORD_LENGTH }),
});
const UserResponse = Type.Object({ id: Type.Integer(), email: Type.String() });
const Ok = Type.Object({ status: Type.Literal("ok") });

// Counted separately for each route and client address.
const rateLimit = { max: 10, timeWindow: "15 minutes" };

export async function authRoutes(
  instance: FastifyInstance,
  { config, db }: { config: Config; db: Database },
) {
  const app = instance.withTypeProvider<TypeBoxTypeProvider>();
  const cookie = { secure: config.baseUrl.startsWith("https:") };

  app.post(
    "/signup",
    {
      config: { rateLimit },
      schema: { body: Signup, response: { 200: UserResponse } },
    },
    async (request, reply) => {
      if (!config.allowSignup) throw new HttpError(403, "Signup is closed");

      const { email, password } = request.body;
      const [user] = await db
        .insert(users)
        .values({
          email: email.toLowerCase(),
          passwordHash: await hashPassword(password),
        })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id, email: users.email });
      if (!user) throw new HttpError(409, "This email already has an account");

      await startSession(db, reply, user.id, cookie);
      return user;
    },
  );

  app.post(
    "/login",
    {
      config: { rateLimit },
      schema: { body: Login, response: { 200: UserResponse } },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()));

      // Always check a hash, so the response time does not reveal the account.
      const matches = await verifyPassword(
        password,
        user?.passwordHash ?? DECOY_HASH,
      );
      if (!user || !matches) {
        throw new HttpError(401, "Wrong email or password");
      }

      await removeExpiredSessions(db, user.id);
      await startSession(db, reply, user.id, cookie);
      return { id: user.id, email: user.email };
    },
  );

  const onRequest = requireUser(db);

  app.post(
    "/logout",
    { onRequest, schema: { response: { 200: Ok } } },
    async (request, reply) => {
      await endSession(db, request, reply);
      return { status: "ok" as const };
    },
  );

  app.get(
    "/me",
    { onRequest, schema: { response: { 200: UserResponse } } },
    async (request) => currentUser(request),
  );
}
