import { randomInt } from "node:crypto";

const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const LENGTH = 7;

// Every top-level path the app uses or may want later.
const RESERVED = new Set([
  "api",
  "app",
  "healthz",
  "readyz",
  "login",
  "signup",
  "admin",
]);

/** Every code, generated or chosen, matches this. */
export const CODE_PATTERN = "^[A-Za-z0-9_-]{3,32}$";
const codePattern = new RegExp(CODE_PATTERN);

export const isCode = (value: string) => codePattern.test(value);

export const isReserved = (code: string) => RESERVED.has(code.toLowerCase());

export function generateCode(): string {
  let code: string;
  do {
    code = "";
    while (code.length < LENGTH) code += ALPHABET[randomInt(ALPHABET.length)];
  } while (isReserved(code));
  return code;
}
