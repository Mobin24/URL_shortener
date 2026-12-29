import { Type } from "typebox";
import type { links } from "./db/schema.ts";

/** A link as the API shows it. */
export const LinkResponse = Type.Object({
  id: Type.Integer(),
  code: Type.String(),
  shortUrl: Type.String(),
  targetUrl: Type.String(),
  createdAt: Type.String(),
  expiresAt: Type.Union([Type.String(), Type.Null()]),
});

export const toLinkResponse = (
  link: typeof links.$inferSelect,
  baseUrl: string,
) => ({
  id: link.id,
  code: link.code,
  shortUrl: `${baseUrl}/${link.code}`,
  targetUrl: link.targetUrl,
  createdAt: link.createdAt.toISOString(),
  expiresAt: link.expiresAt?.toISOString() ?? null,
});
