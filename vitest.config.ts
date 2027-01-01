import { defineConfig } from "vitest/config";
// A test here is quick or it is broken; 30 seconds (not the usual 5) is so that a busy or slow computer does not turn it red.
export default defineConfig({ test: { include: ["src/**/*.test.ts", "web/server/*.test.ts"], testTimeout: 30_000, setupFiles: ["./vitest.setup.ts"] } });
