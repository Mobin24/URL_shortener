import { existsSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

if (existsSync(".env")) process.loadEnvFile(".env");
const api = process.env.BASE_URL || "http://localhost:3010";

export default defineConfig({
  root: "src/web",
  base: "/app/",
  plugins: [react()],
  build: { outDir: "../../dist/web", emptyOutDir: true },
  server: {
    port: 5173,
    strictPort: true,
    // The API accepts changes only from its own origin. Naming it here keeps an
    // exception for development out of the server.
    proxy: { "/api": { target: api, headers: { origin: api } } },
  },
});
