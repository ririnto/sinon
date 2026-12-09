import { availableParallelism } from "node:os";

import { configDefaults, defineConfig } from "vitest/config";

/**
 * Discover root-owned tests without entering independent consumer projects.
 */
export default defineConfig({
  test: {
    exclude: [
      ...configDefaults.exclude,
      "**/.claude/worktrees/**",
      "**/.worktrees/**",
      "plugins/harness/tooling/pnpm/rules/no-box-drawing.test.ts",
      "plugins/harness/tooling/pnpm/rules/no-em-dash.test.ts"
    ],
    include: [
      "{.github/scripts,rules}/**/*.test.ts",
      "plugins/*/tests/**/*.test.ts",
      "plugins/harness/tooling/pnpm/**/*.test.ts"
    ],
    maxConcurrency: 4,
    maxWorkers: Math.min(8, Math.max(4, availableParallelism() - 1))
  }
});
