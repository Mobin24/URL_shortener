import type { FastifyBaseLogger, FastifyRequest } from "fastify";
import type { Database } from "./db/client.ts";
import { clicks } from "./db/schema.ts";
import { logQueryError } from "./errors.ts";
import { classifyBrowser } from "./lib/browsers.ts";
import { referrerHost } from "./lib/urls.ts";

/** Saves clicks in the background, so that no visitor waits for one. */
export function createClickRecorder(db: Database, log: FastifyBaseLogger) {
  const pending = new Set<Promise<void>>();

  async function save(click: typeof clicks.$inferInsert): Promise<void> {
    try {
      await db.insert(clicks).values(click);
    } catch (err) {
      logQueryError(log, err);
    }
  }

  return {
    record(linkId: number, { headers }: FastifyRequest): void {
      const saving = save({
        linkId,
        referrerHost: referrerHost(headers.referer),
        browser: classifyBrowser(headers["user-agent"]),
      });
      pending.add(saving);
      saving.finally(() => pending.delete(saving));
    },

    /** Resolves once every click recorded so far is saved or has failed. */
    async finish(): Promise<void> {
      await Promise.all(pending);
    },
  };
}
