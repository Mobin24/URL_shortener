import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { Database } from "./db/client.ts";
import { healthRoutes } from "./routes/health.ts";

export function buildApp(config: Config, db: Database): FastifyInstance {
  const app = Fastify({
    trustProxy: config.trustProxy,
    logger: {
      level: config.logLevel,
      // The default serializer also logs the client's IP address.
      serializers: { req: ({ method, url }) => ({ method, url }) },
    },
  });

  // Without a listener, losing an idle connection would crash the process. The
  // pool has already dropped it and opens a new one for the next query.
  db.$client.on("error", (err) => {
    app.log.warn({ err }, "lost an idle database connection");
  });

  app.register(healthRoutes, { db });

  return app;
}
