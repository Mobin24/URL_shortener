import { eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Database } from "../db/client.ts";
import { links } from "../db/schema.ts";
import { HttpError } from "../errors.ts";
import { isCode } from "../lib/codes.ts";

export async function redirectRoutes(
  app: FastifyInstance,
  { db }: { db: Database },
) {
  // Fastify matches fixed paths first, so this cannot shadow other routes.
  app.get<{ Params: { code: string } }>("/:code", async (request, reply) => {
    // Errors too: a cached 410 would outlive a change to the expiry date.
    reply.header("cache-control", "no-store");

    const { code } = request.params;
    // Skips a query for paths like /favicon.ico, and bytes PostgreSQL rejects.
    if (!isCode(code)) throw new HttpError(404, "Link not found");

    const [link] = await db
      .select({
        targetUrl: links.targetUrl,
        isGone: sql<boolean>`${links.deletedAt} is not null
          or coalesce(${links.expiresAt} <= now(), false)`,
      })
      .from(links)
      .where(eq(links.code, code));
    if (!link) throw new HttpError(404, "Link not found");
    if (link.isGone) throw new HttpError(410, "This link is no longer active");

    return reply.redirect(link.targetUrl, 302);
  });
}
