import { eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createClickRecorder } from "../clicks.ts";
import type { Database } from "../db/client.ts";
import { links } from "../db/schema.ts";
import { HttpError } from "../errors.ts";
import { isCode } from "../lib/codes.ts";

declare module "fastify" {
  interface FastifyRequest {
    /** Set once a visitor is being redirected. */
    visitedLinkId: number | null;
  }
}

export async function redirectRoutes(
  app: FastifyInstance,
  { db }: { db: Database },
) {
  const recorder = createClickRecorder(db, app.log);
  app.decorateRequest("visitedLinkId", null);

  // Runs after the response is sent, so recording never delays a redirect.
  app.addHook("onResponse", async (request) => {
    if (request.method === "GET" && request.visitedLinkId !== null) {
      recorder.record(request.visitedLinkId, request);
    }
  });
  app.addHook("onClose", () => recorder.finish());

  // Fastify matches fixed paths first, so this cannot shadow other routes.
  app.get<{ Params: { code: string } }>("/:code", async (request, reply) => {
    // Errors too: a cached 410 would outlive a change to the expiry date.
    reply.header("cache-control", "no-store");

    const { code } = request.params;
    // Skips a query for paths like /favicon.ico, and bytes PostgreSQL rejects.
    if (!isCode(code)) throw new HttpError(404, "Link not found");

    const [link] = await db
      .select({
        id: links.id,
        targetUrl: links.targetUrl,
        isGone: sql<boolean>`${links.deletedAt} is not null
          or coalesce(${links.expiresAt} <= now(), false)`,
      })
      .from(links)
      .where(eq(links.code, code));
    if (!link) throw new HttpError(404, "Link not found");
    if (link.isGone) throw new HttpError(410, "This link is no longer active");

    request.visitedLinkId = link.id;
    return reply.redirect(link.targetUrl, 302);
  });
}
