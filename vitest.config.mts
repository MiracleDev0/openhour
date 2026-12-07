import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    // Need a database; run with pnpm test:integration.
    exclude: ["tests/integration/**", "node_modules/**"],
    environment: "node",
  },
});
