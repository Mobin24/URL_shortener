import { buildApp } from "./app.ts";
import { type Config, ConfigError, loadConfig } from "./config.ts";
import { createDatabase } from "./db/client.ts";

function loadConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`Invalid configuration: ${err.message}`);
    process.exit(1);
  }
}

const config = loadConfigOrExit();
const db = createDatabase(config.databaseUrl);
const app = buildApp(config, db);

let stopping = false;
async function shutDown(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return;
  stopping = true;
  app.log.info({ signal }, "shutting down");
  // Waits for open requests, which may still need the database.
  await app.close();
  await db.$client.end();
}

process.on("SIGTERM", shutDown);
process.on("SIGINT", shutDown);

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.fatal({ err }, "could not start");
  process.exitCode = 1;
  await db.$client.end();
}
