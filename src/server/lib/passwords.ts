import {
  randomBytes,
  type ScryptOptions,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

// One of OWASP's equivalent scrypt settings; about 64 MB of memory per hash.
const COST = 2 ** 16;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 2;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

function deriveKey(
  password: string,
  salt: Buffer,
  length: number,
  options: ScryptOptions,
): Promise<Buffer> {
  // The same accented letter can be typed as one code point or as two.
  const normalized = password.normalize("NFKC");
  return new Promise((resolve, reject) => {
    scrypt(normalized, salt, length, options, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

function options(N: number, r: number, p: number): ScryptOptions {
  // Node's default memory limit is too low for our cost.
  return { N, r, p, maxmem: 2 * 128 * N * r };
}

function format(salt: Buffer, key: Buffer): string {
  return [
    "scrypt",
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

/** Matches no password, but takes as long to check as a real hash. */
export const DECOY_HASH = format(
  Buffer.alloc(SALT_LENGTH),
  Buffer.alloc(KEY_LENGTH),
);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(
    password,
    salt,
    KEY_LENGTH,
    options(COST, BLOCK_SIZE, PARALLELIZATION),
  );
  return format(salt, key);
}

/** Uses the parameters stored in the hash, so they can be raised later. */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) {
    throw new Error("Unrecognised password hash");
  }
  const expected = Buffer.from(key, "base64url");
  const actual = await deriveKey(
    password,
    Buffer.from(salt, "base64url"),
    expected.length,
    options(Number(N), Number(r), Number(p)),
  );
  return timingSafeEqual(actual, expected);
}
