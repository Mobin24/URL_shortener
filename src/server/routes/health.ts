import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import type { FastifyInstance } from "fastify";
import { Type } from "typebox";
import type { Database } from "../db/client.ts";

const Ok = Type.Object({ status: Type.Literal("ok") });
const Unavailable = Type.Object({ status: Type.Literal("unavailable") });

export async function healthRoutes(
  instance: FastifyInstance,
  { db }: { db: Database },
) {
  const app = instance.withTypeProvider<TypeBoxTypeProvider>();

  app.get("/healthz", { schema: { response: { 200: Ok } } }, async () => ({
    status: "ok" as const,
  }));

  app.get(
    "/readyz",
    { schema: { response: { 200: Ok, 503: Unavailable } } },
    async (request, reply) => {
      try {
        await db.$client.query("select 1");
      } catch (err) {
        request.log.warn({ err }, "database is not reachable");
        return reply.code(503).send({ status: "unavailable" });
      }
      return { status: "ok" as const };
    },
  );
}
