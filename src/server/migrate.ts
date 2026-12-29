import { readDatabaseUrl } from "./config.ts";
import { applyMigrations } from "./db/migrations.ts";

try {
  await applyMigrations(readDatabaseUrl());
  console.log("Migrations are up to date");
} catch (err) {
  console.error("Migration failed:", err);
  process.exitCode = 1;
}
