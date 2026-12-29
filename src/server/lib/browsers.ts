export type Browser =
  "Chrome" | "Firefox" | "Safari" | "Edge" | "bot" | "other";

// The first match wins. Most browsers also claim to be the ones they imitate,
// so the specific names come before Chrome, and Safari comes last.
const PATTERNS: [Browser, RegExp][] = [
  // Cubot is a phone maker whose name appears in ordinary Chrome requests.
  [
    "bot",
    /(?<!cu)bot\b|crawler|spider|externalhit|headless|^(curl|wget|python)/i,
  ],
  ["Edge", /\bEdg(e|A|iOS)?\//],
  ["other", /\b(OPR|Opera|SamsungBrowser|Vivaldi|YaBrowser)\//],
  ["Firefox", /\b(Firefox|FxiOS)\//],
  ["Chrome", /\b(Chrome|Chromium|CriOS)\//],
  ["Safari", /\bSafari\//],
];

export function classifyBrowser(userAgent: string | undefined): Browser {
  if (!userAgent) return "other";
  return (
    PATTERNS.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? "other"
  );
}
