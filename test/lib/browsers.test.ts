import { expect, test } from "vitest";
import { classifyBrowser } from "../../src/server/lib/browsers.ts";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
const WEBKIT = "AppleWebKit/537.36 (KHTML, like Gecko)";
const IOS_WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";

test.each([
  ["Chrome", `${WINDOWS} ${WEBKIT} Chrome/143.0.0.0 Safari/537.36`],
  ["Chrome", `${IPHONE} ${IOS_WEBKIT} CriOS/143.0 Mobile/15E148 Safari/604.1`],
  [
    "Chrome",
    `Mozilla/5.0 (Linux; Android 13; CUBOT X70) ${WEBKIT} Chrome/143.0.0.0 Mobile Safari/537.36`,
  ],
  ["Edge", `${WINDOWS} ${WEBKIT} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`],
  [
    "Edge",
    `${IPHONE} ${IOS_WEBKIT} Version/18.0 EdgiOS/143.0 Mobile/15E148 Safari/604.1`,
  ],
  [
    "Firefox",
    "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0",
  ],
  ["Firefox", `${IPHONE} ${IOS_WEBKIT} FxiOS/146.0 Mobile/15E148 Safari/605.1`],
  [
    "Safari",
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${IOS_WEBKIT} Version/18.0 Safari/605.1.15`,
  ],
  [
    "bot",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  ],
  [
    "bot",
    `${WINDOWS} ${WEBKIT} (compatible; bingbot/2.0) Chrome/143.0.0.0 Safari/537.36`,
  ],
  ["bot", "facebookexternalhit/1.1"],
  ["bot", "curl/8.17.0"],
  [
    "other",
    `${WINDOWS} ${WEBKIT} Chrome/143.0.0.0 Safari/537.36 OPR/125.0.0.0`,
  ],
  ["other", "SomethingElse/1.0"],
  ["other", ""],
  ["other", undefined],
])("%s: %s", (family, userAgent) => {
  expect(classifyBrowser(userAgent)).toBe(family);
});
