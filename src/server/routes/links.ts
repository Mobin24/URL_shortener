import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { and, desc, eq, getTableColumns, isNull, lt } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { Type } from "typebox";
import type { Config } from "../config.ts";
import type { Database } from "../db/client.ts";
import { ownLink } from "../db/queries.ts";
import { clicks, links } from "../db/schema.ts";
import { HttpError } from "../errors.ts";
import { CODE_PATTERN, generateCode, isReserved } from "../lib/codes.ts";
import { MAX_URL_LENGTH, parseTargetUrl } from "../lib/urls.ts";
import { currentUser, requireUser } from "../sessions.ts";

const MAX_CODE_RETRIES = 5;

const Id = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const TargetUrl = Type.String({ maxLength: MAX_URL_LENGTH });
const ExpiresAt = Type.Union([
  Type.String({ format: "date-time" }),
  Type.Null(),
]);

const CreateLink = Type.Object({
  targetUrl: TargetUrl,
  alias: Type.Optional(Type.String({ pattern: CODE_PATTERN })),
  expiresAt: Type.Optional(ExpiresAt),
});
const EditLink = Type.Object({
  targetUrl: Type.Optional(TargetUrl),
  expiresAt: Type.Optional(ExpiresAt),
});
const LinkParams = Type.Object({ id: Id });
const ListQuery = Type.Object({
  limit: Type.Integer({ minimum: 1, maximum: 100, default: 20 }),
  before: Type.Optional(Id),
});

const LinkResponse = Type.Object({
  id: Type.Integer(),
  code: Type.String(),
  shortUrl: Type.String(),
  targetUrl: Type.String(),
  createdAt: Type.String(),
  expiresAt: Type.Union([Type.String(), Type.Null()]),
});
const ListResponse = Type.Object({
  links: Type.Array(
    Type.Object({ ...LinkResponse.properties, clicks: Type.Integer() }),
  ),
  /** Pass as `before` to get the next page. Null on the last one. */
  next: Type.Union([Type.Integer(), Type.Null()]),
});

type Link = typeof links.$inferSelect;

function parseExpiry(value: string | null): Date | null {
  if (value === null) return null;
  const date = new Date(value);
  // Written this way round so that an invalid date is refused as well.
  if (!(date.getTime() > Date.now())) {
    throw new HttpError(400, "The expiry date must be in the future");
  }
  return date;
}

export async function linkRoutes(
  instance: FastifyInstance,
  { config, db }: { config: Config; db: Database },
) {
  const app = instance.withTypeProvider<TypeBoxTypeProvider>();
  app.addHook("onRequest", requireUser(db));

  function parseTarget(input: string): string {
    const targetUrl = parseTargetUrl(input, config.baseUrl);
    if (!targetUrl) {
      throw new HttpError(
        400,
        "The target must be an http or https address on another site",
      );
    }
    return targetUrl;
  }

  const toResponse = (link: Link) => ({
    id: link.id,
    code: link.code,
    shortUrl: `${config.baseUrl}/${link.code}`,
    targetUrl: link.targetUrl,
    createdAt: link.createdAt.toISOString(),
    expiresAt: link.expiresAt?.toISOString() ?? null,
  });

  /** Returns undefined if the code is taken. */
  async function insertLink(values: typeof links.$inferInsert) {
    const [link] = await db
      .insert(links)
      .values(values)
      .onConflictDoNothing({ target: links.code })
      .returning();
    return link;
  }

  app.post(
    "/",
    {
      config: { rateLimit: { max: 100, timeWindow: "15 minutes" } },
      schema: { body: CreateLink, response: { 201: LinkResponse } },
    },
    async (request, reply) => {
      const { alias, expiresAt = null } = request.body;
      const values = {
        userId: currentUser(request).id,
        targetUrl: parseTarget(request.body.targetUrl),
        expiresAt: parseExpiry(expiresAt),
      };

      if (alias !== undefined) {
        if (isReserved(alias)) {
          throw new HttpError(400, "This alias is reserved");
        }
        const link = await insertLink({ ...values, code: alias });
        if (!link) throw new HttpError(409, "This alias is already taken");
        return reply.code(201).send(toResponse(link));
      }

      for (let retries = 0; retries <= MAX_CODE_RETRIES; retries++) {
        const link = await insertLink({ ...values, code: generateCode() });
        if (link) return reply.code(201).send(toResponse(link));
      }
      throw new Error("Could not find a free code");
    },
  );

  app.get(
    "/",
    { schema: { querystring: ListQuery, response: { 200: ListResponse } } },
    async (request) => {
      const { limit, before } = request.query;
      // One extra row shows whether there is another page.
      const rows = await db
        .select({
          ...getTableColumns(links),
          clicks: db.$count(clicks, eq(clicks.linkId, links.id)),
        })
        .from(links)
        .where(
          and(
            eq(links.userId, currentUser(request).id),
            isNull(links.deletedAt),
            before === undefined ? undefined : lt(links.id, before),
          ),
        )
        .orderBy(desc(links.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      return {
        links: page.map((link) => ({
          ...toResponse(link),
          clicks: link.clicks,
        })),
        next: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
      };
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        params: LinkParams,
        body: EditLink,
        response: { 200: LinkResponse },
      },
    },
    async (request) => {
      const { targetUrl, expiresAt } = request.body;
      if (targetUrl === undefined && expiresAt === undefined) {
        throw new HttpError(400, "Give a targetUrl or an expiresAt to change");
      }
      const [link] = await db
        .update(links)
        .set({
          ...(targetUrl !== undefined && { targetUrl: parseTarget(targetUrl) }),
          ...(expiresAt !== undefined && { expiresAt: parseExpiry(expiresAt) }),
        })
        .where(ownLink(request.params.id, currentUser(request).id))
        .returning();
      if (!link) throw new HttpError(404, "Link not found");
      return toResponse(link);
    },
  );

  // Keeps the row, so nobody can take over a code that was already shared.
  app.delete(
    "/:id",
    { schema: { params: LinkParams, response: { 204: Type.Null() } } },
    async (request, reply) => {
      const deleted = await db
        .update(links)
        .set({ deletedAt: new Date() })
        .where(ownLink(request.params.id, currentUser(request).id))
        .returning({ id: links.id });
      if (deleted.length === 0) throw new HttpError(404, "Link not found");
      return reply.code(204).send(null);
    },
  );
}
