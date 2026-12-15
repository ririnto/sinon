import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

/**
 * Repository Oxlint configuration shared by all publishable packages.
 */
export default defineConfig({
  env: core.env,
  extends: [core],
  jsPlugins: [
    { name: "react-hooks-js", specifier: "eslint-plugin-react-hooks" },
    "./plugins/harness/tooling/pnpm/plugins/no-direct-use-effect.ts"
  ],
  options: { typeAware: true, typeCheck: true },
  overrides: [
    {
      files: ["plugins/observability-assets/tests/promtool/**/*.test.ts"],
      plugins: [...(core.plugins ?? []), "vitest"],
      rules: {
        "vitest/require-to-throw-message": "deny"
      }
    }
  ],
  rules: {
    "jsdoc/require-param-description": "allow",
    "jsdoc/require-property": "allow",
    "jsdoc/require-property-description": "allow",
    "jsdoc/require-returns-description": "allow",
    "jsdoc/require-throws-description": "allow",
    "jsdoc/require-yields": "allow",
    "jsdoc/require-yields-description": "allow",
    "typescript/ban-ts-comment": ["error", { "ts-expect-error": false }],
    "typescript/no-floating-promises": ["error", { ignoreVoid: false }],
    "oxc/no-accumulating-spread": "deny",
    "react-effects/no-direct-use-effect": "deny",
    "react-hooks-js/immutability": "deny",
    "react-hooks-js/purity": "deny",
    "react-hooks-js/rules-of-hooks": "deny",
    "react-hooks-js/set-state-in-effect": "deny",
    "react-hooks-js/set-state-in-render": "deny"
  }
});
