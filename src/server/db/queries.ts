import { and, eq, isNull } from "drizzle-orm";
import { links } from "./schema.ts";

/** Matches only a link that exists and belongs to this user. */
export const ownLink = (id: number, userId: number) =>
  and(eq(links.id, id), eq(links.userId, userId), isNull(links.deletedAt));
