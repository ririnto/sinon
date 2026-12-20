import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

const scriptFiles = ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"];

const promtoolTests = [
  "plugins/observability-assets/tests/promtool/**/*.test.ts"
];

/**
 * Repository Oxlint configuration shared by all publishable packages.
 */
export default defineConfig({
  env: core.env,
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "plugins/harness/scripts/vendor/yaml.cjs"
  ],
  extends: [core],
  jsPlugins: [
    { name: "react-hooks-js", specifier: "eslint-plugin-react-hooks" },
    "./plugins/harness/tooling/pnpm/plugins/no-direct-use-effect.ts"
  ],
  options: { typeAware: true, typeCheck: true },
  overrides: [
    {
      files: scriptFiles,
      rules: { "unicorn/no-useless-undefined": "off" }
    },
    {
      files: ["**/*.{ts,tsx,mts}"],
      rules: { "typescript/no-require-imports": "error" }
    },
    {
      excludeFiles: promtoolTests,
      files: scriptFiles,
      plugins: [...(core.plugins ?? []), "react"],
      rules: {
        "react/exhaustive-deps": "error",
        "react/exhaustive-effect-dependencies": "error",
        "react/set-state-in-effect": "error"
      }
    },
    {
      files: promtoolTests,
      plugins: [...(core.plugins ?? []), "vitest"],
      rules: {
        "vitest/require-to-throw-message": "deny"
      }
    }
  ],
  rules: {
    "eslint/no-useless-assignment": "error",
    "eslint/no-void": ["error", { allowAsStatement: false }],
    "import/no-dynamic-require": "error",
    "jsdoc/require-param-description": "allow",
    "jsdoc/require-property": "allow",
    "jsdoc/require-property-description": "allow",
    "jsdoc/require-returns-description": "allow",
    "jsdoc/require-throws-description": "allow",
    "jsdoc/require-yields": "allow",
    "jsdoc/require-yields-description": "allow",
    "typescript/ban-ts-comment": ["error", { "ts-expect-error": false }],
    "typescript/no-floating-promises": ["error", { ignoreVoid: false }],
    "typescript/require-await": "error",
    "unicorn/no-useless-iterator-to-array": "error",
    "oxc/no-accumulating-spread": "deny",
    "promise/no-return-in-finally": "error",
    "react-effects/no-direct-use-effect": "deny",
    "react-hooks-js/immutability": "deny",
    "react-hooks-js/purity": "deny",
    "react-hooks-js/rules-of-hooks": "deny",
    "react-hooks-js/set-state-in-effect": "deny",
    "react-hooks-js/set-state-in-render": "deny"
  }
});
