import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve("src") } },
  test: { include: ["tests/**/*.test.ts"], globalSetup: "tests/global-setup.ts", testTimeout: 20_000 },
});
