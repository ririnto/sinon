import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

/**
 * Configure the pnpm profile's native format checks.
 */
export default defineConfig({
  ...ultracite,
  ignorePatterns: [...(ultracite.ignorePatterns ?? []), "**/*.md"],
  overrides: [{ files: ["**/tsconfig.json"], options: { printWidth: 1 } }],
  trailingComma: "none"
});
