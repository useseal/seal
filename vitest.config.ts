import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*", "apps/mcp-proxy"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      exclude: [
        "**/dist/**",
        "**/dist-tsc/**",
        "**/coverage/**",
        "**/*.config.ts",
        "**/*.test.ts",
        "**/test/**",
      ],
      // The policy engine and the audit hash chain are the trust core: they decide
      // allow/deny and they are what an auditor reads. Both land in shared in A1.
      thresholds: {
        "packages/shared/src/policy/**": {
          statements: 95,
          branches: 95,
          functions: 95,
          lines: 95,
        },
        "packages/shared/src/audit/hash.ts": {
          statements: 95,
          branches: 95,
          functions: 95,
          lines: 95,
        },
      },
    },
  },
});
