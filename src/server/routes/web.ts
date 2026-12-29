import { readdir, readFile } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import type { FastifyInstance, FastifyReply } from "fastify";
import { HttpError } from "../errors.ts";

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

type BuiltFile = { type: string; content: Buffer };

/** Reads the whole build, which is small. Empty if there is none. */
async function readBuild(dir: string): Promise<Map<string, BuiltFile>> {
  const files = new Map<string, BuiltFile>();
  const entries = await readdir(dir, { recursive: true }).catch((err) => {
    if (err.code === "ENOENT") return [];
    throw err;
  });
  for (const entry of entries) {
    const type = TYPES[extname(entry)];
    if (!type) continue;
    const content = await readFile(join(dir, entry));
    files.set(entry.replaceAll(sep, "/"), { type, content });
  }
  return files;
}

export async function webRoutes(
  app: FastifyInstance,
  { webDir }: { webDir: string },
) {
  // Requests only look files up in this map, so they cannot reach the disk.
  const files = await readBuild(webDir);
  if (files.size === 0) app.log.warn("the web UI has not been built");

  app.get("/", (_request, reply) => reply.redirect("/app/", 302));
  app.get("/app", (_request, reply) => reply.redirect("/app/", 302));

  app.get<{ Params: { "*": string } }>("/app/*", (request, reply) => {
    const path = request.params["*"];
    if (path.startsWith("assets/")) {
      const asset = files.get(path);
      if (!asset) throw new HttpError(404, "File not found");
      // A changed file gets a new name.
      return send(reply, asset, "public, max-age=31536000, immutable");
    }
    // Every other path is a page, which the browser code picks from the URL.
    const page = files.get("index.html");
    if (!page) {
      throw new HttpError(404, "The web UI is not built. Run pnpm build.");
    }
    return send(reply, page, "no-cache");
  });

  function send(reply: FastifyReply, file: BuiltFile, caching: string) {
    return reply
      .headers({
        "content-type": file.type,
        "cache-control": caching,
        "content-security-policy": POLICY,
        "referrer-policy": "same-origin",
      })
      .send(file.content);
  }
}
