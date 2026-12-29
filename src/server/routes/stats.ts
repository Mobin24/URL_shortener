import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { and, asc, count, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { Type } from "typebox";
import type { Config } from "../config.ts";
import type { Database } from "../db/client.ts";
import { ownLink } from "../db/queries.ts";
import { clicks, links } from "../db/schema.ts";
import { HttpError } from "../errors.ts";
import { LinkResponse, toLinkResponse } from "../link-response.ts";
import { currentUser, requireUser } from "../sessions.ts";

const DAY = 24 * 60 * 60 * 1000;
const MAX_REFERRERS = 10;

const Params = Type.Object({
  id: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
});
const Query = Type.Object({
  days: Type.Integer({ minimum: 1, maximum: 365, default: 30 }),
});
const StatsResponse = Type.Object({
  link: LinkResponse,
  clicks: Type.Integer(),
  days: Type.Array(
    Type.Object({ date: Type.String(), clicks: Type.Integer() }),
  ),
  referrers: Type.Array(
    Type.Object({ host: Type.String(), clicks: Type.Integer() }),
  ),
  browsers: Type.Array(
    Type.Object({ browser: Type.String(), clicks: Type.Integer() }),
  ),
});

/** The last days in UTC as YYYY-MM-DD, oldest first, ending today. */
function lastDays(count: number): string[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) =>
    new Date(now - (count - 1 - i) * DAY).toISOString().slice(0, 10),
  );
}

export async function statsRoutes(
  instance: FastifyInstance,
  { config, db }: { config: Config; db: Database },
) {
  const app = instance.withTypeProvider<TypeBoxTypeProvider>();
  app.addHook("onRequest", requireUser(db));

  app.get(
    "/:id/stats",
    {
      schema: {
        params: Params,
        querystring: Query,
        response: { 200: StatsResponse },
      },
    },
    async (request) => {
      const own = ownLink(request.params.id, currentUser(request).id);
      const [link] = await db.select().from(links).where(own);
      if (!link) throw new HttpError(404, "Link not found");

      const dates = lastDays(request.query.days);
      const inPeriod = and(
        own,
        gte(clicks.clickedAt, new Date(`${dates[0]}T00:00:00Z`)),
      );
      const ofLink = eq(links.id, clicks.linkId);
      const date = sql<string>`to_char(${clicks.clickedAt} at time zone 'UTC', 'YYYY-MM-DD')`;

      const [byDay, byReferrer, byBrowser] = await Promise.all([
        db
          .select({ date, clicks: count() })
          .from(clicks)
          .innerJoin(links, ofLink)
          .where(inPeriod)
          .groupBy(date),
        db
          .select({
            host: sql<string>`${clicks.referrerHost}`,
            clicks: count(),
          })
          .from(clicks)
          .innerJoin(links, ofLink)
          .where(and(inPeriod, isNotNull(clicks.referrerHost)))
          .groupBy(clicks.referrerHost)
          .orderBy(desc(count()), asc(clicks.referrerHost))
          .limit(MAX_REFERRERS),
        db
          .select({ browser: clicks.browser, clicks: count() })
          .from(clicks)
          .innerJoin(links, ofLink)
          .where(inPeriod)
          .groupBy(clicks.browser)
          .orderBy(desc(count()), asc(clicks.browser)),
      ]);

      const clicksOn = new Map(byDay.map((day) => [day.date, day.clicks]));
      const days = dates.map((day) => ({
        date: day,
        clicks: clicksOn.get(day) ?? 0,
      }));
      return {
        link: toLinkResponse(link, config.baseUrl),
        clicks: days.reduce((total, day) => total + day.clicks, 0),
        days,
        referrers: byReferrer,
        browsers: byBrowser,
      };
    },
  );
}
