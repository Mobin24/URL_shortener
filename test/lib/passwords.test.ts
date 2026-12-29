import { expect, test } from "vitest";
import {
  hashPassword,
  verifyPassword,
} from "../../src/server/lib/passwords.ts";

test("a password verifies only against its own hash", async () => {
  const stored = await hashPassword("correct horse battery");
  expect(await verifyPassword("correct horse battery", stored)).toBe(true);
  expect(await verifyPassword("correct horse batterz", stored)).toBe(false);
});

test("the same password gets a different salt each time", async () => {
  const [first, second] = await Promise.all([
    hashPassword("correct horse battery"),
    hashPassword("correct horse battery"),
  ]);
  expect(first).not.toBe(second);
});

test("a hash made with older parameters still verifies", async () => {
  // Third test vector from RFC 7914, section 12: N=16384, r=8, p=1.
  const salt = Buffer.from("SodiumChloride").toString("base64url");
  const key = Buffer.from(
    "7023bdcb3afd7348461c06cd81fd38ebfda8fbba904f8e3ea9b543f6545da1f2" +
      "d5432955613f0fcf62d49705242a9af9e61e85dc0d651e40dfcf017b45575887",
    "hex",
  ).toString("base64url");
  const stored = `scrypt$16384$8$1$${salt}$${key}`;

  expect(await verifyPassword("pleaseletmein", stored)).toBe(true);
  expect(await verifyPassword("pleaseletmeout", stored)).toBe(false);
});

test("accents verify however the keyboard composed them", async () => {
  const stored = await hashPassword("caf\u00e9 au lait");
  expect(await verifyPassword("cafe\u0301 au lait", stored)).toBe(true);
});
