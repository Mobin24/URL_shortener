export const MAX_URL_LENGTH = 2048;

// "example.com." and "example.com" are the same host.
const hostOf = (url: URL) =>
  `${url.hostname.replace(/\.$/, "")}:${url.port || "default"}`;

/**
 * Returns the URL in the normalised form that is safe to send in a header, or
 * null if links may not point to it.
 */
export function parseTargetUrl(input: string, baseUrl: string): string | null {
  const url = URL.parse(input);
  if (!url) return null;
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  // A link to the shortener itself could redirect in a loop.
  if (hostOf(url) === hostOf(new URL(baseUrl))) return null;
  // Normalising can lengthen it, by percent-encoding for example.
  return url.href.length <= MAX_URL_LENGTH ? url.href : null;
}
