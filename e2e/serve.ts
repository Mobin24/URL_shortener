// Runs the production build on a temporary database, dropped at the end.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createTestDatabase } from "../test/support/database.ts";

const database = await createTestDatabase();
const server = spawn(process.execPath, ["dist/server/index.js"], {
  env: { ...process.env, DATABASE_URL: database.url },
  stdio: "inherit",
});
const exited = once(server, "exit");

process.on("SIGTERM", () => server.kill("SIGTERM"));
process.on("SIGINT", () => server.kill("SIGINT"));

await exited;
await database.drop();
