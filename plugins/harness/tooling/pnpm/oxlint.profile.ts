import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

const scriptFiles = ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"];

/**
 * Configure the pnpm profile's native lint checks.
 */
export default defineConfig({
  ...(core.env === undefined ? {} : { env: core.env }),
  extends: [core],
  ...(core.ignorePatterns === undefined
    ? {}
    : { ignorePatterns: core.ignorePatterns }),
  jsPlugins: [
    { name: "react-hooks-js", specifier: "eslint-plugin-react-hooks" },
    "./plugins/no-direct-use-effect.ts",
    "./plugins/tsdoc-plugin.ts",
    {
      name: "function-spacing",
      specifier: "./plugins/no-blank-lines-in-functions.ts"
    },
    {
      name: "function-comments",
      specifier: "./plugins/no-inline-comments-in-functions.ts"
    },
    { name: "test-spacing", specifier: "./plugins/sibling-test-spacing.ts" }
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
      files: scriptFiles,
      plugins: [...(core.plugins ?? []), "react"],
      rules: {
        "react/exhaustive-deps": "error",
        "react/exhaustive-effect-dependencies": "error",
        "react/set-state-in-effect": "error"
      }
    },
    {
      files: ["**/*.{js,jsx,mjs,cjs}"],
      rules: {
        "jsdoc/require-param-name": "deny",
        "jsdoc/require-param-type": "deny",
        "jsdoc/require-returns-type": "deny"
      }
    }
  ],
  rules: {
    "eslint/no-useless-assignment": "error",
    "eslint/no-void": ["error", { allowAsStatement: false }],
    "function-comments/no-inline-comments-in-functions": "deny",
    "function-spacing/no-blank-lines-in-functions": "deny",
    "import/no-dynamic-require": "error",
    "jsdoc/require-param-description": "allow",
    "jsdoc/require-property": "allow",
    "jsdoc/require-property-description": "allow",
    "jsdoc/require-returns-description": "allow",
    "jsdoc/require-throws-description": "allow",
    "jsdoc/require-yields": "allow",
    "jsdoc/require-yields-description": "allow",
    "oxc/no-accumulating-spread": "deny",
    "promise/no-return-in-finally": "error",
    "react-effects/no-direct-use-effect": "deny",
    "react-hooks-js/immutability": "deny",
    "react-hooks-js/purity": "deny",
    "react-hooks-js/rules-of-hooks": "deny",
    "react-hooks-js/set-state-in-effect": "deny",
    "react-hooks-js/set-state-in-render": "deny",
    "test-spacing/sibling-test-spacing": "deny",
    "tsdoc/multiline-export-tsdoc": "deny",
    "typescript/ban-ts-comment": ["error", { "ts-expect-error": false }],
    "typescript/consistent-type-imports": [
      "error",
      { fixStyle: "separate-type-imports", prefer: "type-imports" }
    ],
    "typescript/no-floating-promises": ["error", { ignoreVoid: false }],
    "typescript/require-await": "error",
    "unicorn/no-useless-iterator-to-array": "error"
  }
});
