import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Integration tests talk to a real Postgres: CI's service container, or the
// Neon dev branch in .env locally. Never point DATABASE_URL at production.
if (!process.env.DATABASE_URL && existsSync(".env"))
  process.loadEnvFile(".env");
// Test bookings must never reach the real Inngest.
process.env.NO_BACKGROUND_JOBS = "1";

export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      // Server-only modules refuse to load outside Next; these tests are server code.
      "server-only": fileURLToPath(
        new URL("./tests/integration/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
