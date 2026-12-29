import { isIPv4 } from "node:net";

export const MAX_URL_LENGTH = 2048;
const MAX_HOST_LENGTH = 253;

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

/** The host name of a referring site. Null for apps, and for IP addresses. */
export function referrerHost(referrer: string | undefined): string | null {
  const url = referrer ? URL.parse(referrer) : null;
  if (url?.protocol !== "http:" && url?.protocol !== "https:") return null;
  const isAddress = url.hostname.startsWith("[") || isIPv4(url.hostname);
  return isAddress || url.hostname.length > MAX_HOST_LENGTH
    ? null
    : url.hostname;
}
