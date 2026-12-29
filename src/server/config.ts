const LOG_LEVELS = [
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
] as const;

export type Config = {
  host: string;
  port: number;
  databaseUrl: string;
  trustProxy: boolean;
  logLevel: (typeof LOG_LEVELS)[number];
};

type Environment = Record<string, string | undefined>;

/** Messages name the variable but never its value, which may hold a password. */
export class ConfigError extends Error {}

export function loadConfig(env: Environment = process.env): Config {
  return {
    host: env.HOST || "127.0.0.1",
    port: readPort(env),
    databaseUrl: readDatabaseUrl(env),
    trustProxy: readBoolean(env, "TRUST_PROXY", false),
    logLevel: readLogLevel(env),
  };
}

export function readDatabaseUrl(env: Environment = process.env): string {
  const value = env.DATABASE_URL;
  if (!value) throw new ConfigError("DATABASE_URL is required");
  const protocol = URL.parse(value)?.protocol;
  if (protocol !== "postgres:" && protocol !== "postgresql:") {
    throw new ConfigError("DATABASE_URL must be a postgres:// URL");
  }
  return value;
}

function readPort(env: Environment): number {
  const value = env.PORT || "3010";
  const port = Number(value);
  // 0 asks the operating system for any free port.
  if (!/^\d+$/.test(value) || port > 65535) {
    throw new ConfigError("PORT must be a whole number from 0 to 65535");
  }
  return port;
}

function readBoolean(
  env: Environment,
  name: string,
  fallback: boolean,
): boolean {
  const value = env[name];
  if (!value) return fallback;
  if (value !== "true" && value !== "false") {
    throw new ConfigError(`${name} must be true or false`);
  }
  return value === "true";
}

function readLogLevel(env: Environment): Config["logLevel"] {
  const value = env.LOG_LEVEL || "info";
  const level = LOG_LEVELS.find((candidate) => candidate === value);
  if (!level) {
    throw new ConfigError(`LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}`);
  }
  return level;
}
