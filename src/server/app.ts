import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance, LogController } from "fastify";
import type { Config } from "./config.ts";
import type { Database } from "./db/client.ts";
import { HttpError, handleError } from "./errors.ts";
import { authRoutes } from "./routes/auth.ts";
import { healthRoutes } from "./routes/health.ts";
import { linkRoutes } from "./routes/links.ts";
import { redirectRoutes } from "./routes/redirect.ts";
import { statsRoutes } from "./routes/stats.ts";
import { webRoutes } from "./routes/web.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function buildApp(config: Config, db: Database): FastifyInstance {
  const app = Fastify({
    // Trust only the proxy that connects to us. Earlier X-Forwarded-For entries
    // come from the client, who could change them to escape the rate limits.
    trustProxy: config.trustProxy
      ? (_address: string, hop: number) => hop === 0
      : false,
    logger: {
      level: config.logLevel,
      // The default serializer also logs the client's IP address.
      serializers: { req: ({ method, url }) => ({ method, url }) },
    },
    // Docker asks every few seconds. Failures are still logged by the route.
    logController: new LogController({
      disableRequestLogging: ({ url }) => url === "/readyz",
    }),
  });

  // Without a listener, losing an idle connection would crash the process. The
  // pool has already dropped it and opens a new one for the next query.
  db.$client.on("error", (err) => {
    app.log.warn({ err }, "lost an idle database connection");
  });

  app.setErrorHandler(handleError);

  app.addHook("onRequest", async (_request, reply) => {
    reply.header("x-content-type-options", "nosniff");
  });

  // Browsers always send Origin here, so another site cannot use the session.
  app.addHook("onRequest", async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (request.headers.origin !== config.baseUrl) {
      throw new HttpError(403, "This origin is not allowed");
    }
  });

  app.decorateRequest("user", null);
  app.register(cookie);
  app.register(rateLimit, { global: false });
  app.register(healthRoutes, { db });
  app.register(authRoutes, { prefix: "/api/auth", config, db });
  app.register(linkRoutes, { prefix: "/api/links", config, db });
  app.register(statsRoutes, { prefix: "/api/links", config, db });
  app.register(webRoutes, { webDir: config.webDir });
  app.register(redirectRoutes, { db });

  return app;
}
