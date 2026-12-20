---
metadata:
  reference:
    TypeScript configurations:
      url:
        - https://www.npmjs.com/package/@tsconfig/node-lts
        - https://www.npmjs.com/package/@tsconfig/vite-react
        - https://www.npmjs.com/package/@vue/tsconfig
        - https://www.npmjs.com/package/@tsconfig/react-native
        - https://www.npmjs.com/package/@tsconfig/next
    pnpm:
      url:
        - https://pnpm.io/installation
        - https://pnpm.io/catalogs
        - https://pnpm.io/cli/install
    TypeDoc:
      url:
        - https://typedoc.org/documents/Options.Input.html
        - https://typedoc.org/documents/Options.Validation.html
    Node.js:
      url: https://nodejs.org/en/about/previous-releases
    setup-node:
      tag: v7.1.0
      url: https://raw.githubusercontent.com/actions/setup-node/v7.1.0/docs/advanced-usage.md
    pnpm/action-setup:
      tag: v6.1.1
      url: https://raw.githubusercontent.com/pnpm/action-setup/v6.1.1/README.md
    npm install:
      url: https://docs.npmjs.com/cli/v11/commands/npm-install/
    Oxlint:
      version: 1.97.0
      url:
        - https://oxc.rs/docs/guide/usage/linter/config.md
        - https://oxc.rs/docs/guide/usage/linter/rules/unicorn/no-useless-undefined.md
        - https://oxc.rs/docs/guide/usage/linter/rules/typescript/consistent-return.md
        - https://oxc.rs/docs/guide/usage/linter/writing-js-plugins.md
        - https://registry.npmjs.org/oxlint/1.97.0
    Playwright lint rules:
      tag: v2.12.3
      url: https://raw.githubusercontent.com/playwright-community/eslint-plugin-playwright/v2.12.3/docs/rules/missing-playwright-await.md
    Oxfmt:
      version: 0.82.0
      url:
        - https://oxc.rs/docs/guide/usage/formatter/config.md
        - https://registry.npmjs.org/oxfmt/0.82.0
    Markdownlint CLI2:
      version: 0.24.2
      url: https://raw.githubusercontent.com/DavidAnson/markdownlint-cli2/v0.24.2/README.md
    Markdownlint:
      version: 0.42.2
      url:
        - https://raw.githubusercontent.com/DavidAnson/markdownlint/v0.42.2/doc/Rules.md
        - https://raw.githubusercontent.com/DavidAnson/markdownlint/v0.42.2/doc/CustomRules.md
    React lint rules:
      version: 7.1.1
      url:
        - https://react.dev/reference/eslint-plugin-react-hooks
        - https://react.dev/reference/eslint-plugin-react-hooks/lints/set-state-in-render
        - https://react.dev/reference/eslint-plugin-react-hooks/lints/set-state-in-effect
    Oxlint React Compiler rules:
      url: https://oxc.rs/docs/guide/usage/linter/rules/react/set-state-in-render.html
    Ultracite:
      version: 8.3.2
      url: https://raw.githubusercontent.com/haydenbleasel/ultracite/ultracite%408.3.2/packages/cli/README.md
    TypeScript compiler options:
      url:
        - https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html
        - https://www.typescriptlang.org/tsconfig/outDir.html
        - https://www.typescriptlang.org/tsconfig/rewriteRelativeImportExtensions.html
        - https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html
        - https://www.typescriptlang.org/tsconfig/verbatimModuleSyntax.html
    npm-run-all2:
      version: 9.1.0
      url: https://registry.npmjs.org/npm-run-all2/9.1.0
    Husky:
      version: 9.1.7
      url:
        - https://raw.githubusercontent.com/typicode/husky/v9.1.7/docs/get-started.md
        - https://raw.githubusercontent.com/typicode/husky/v9.1.7/docs/how-to.md
    Oxlint Plugin API:
      version: 1.97.0
      url: https://registry.npmjs.org/@oxlint/plugins/1.97.0
---

# pnpm

Use this profile for a pnpm-managed JavaScript, TypeScript, or JSX project.
Use the [project baseline](baseline.md) for eligibility and fresh-root materialization.
For frontend or React code, also read [frontend guidance](frontend.md).

## Detection And Selection

Select pnpm explicitly when the target uses pnpm.
Automatic detection requires `pnpm-lock.yaml`, `pnpm-workspace.yaml`, or a `packageManager` value beginning with `pnpm@`.
A `package.json` file alone does not prove that the target uses pnpm.
Inspect each package root in a monorepo and install the profile at each selected root.

## Managed Sources

The profile provides one root `oxlint.config.ts`, one root `oxfmt.config.ts`, `plugins/`, `rules/`, and `.markdownlint-cli2.jsonc` as native lint and format sources.
The installer copies `tooling/pnpm/oxlint.profile.ts` and `tooling/pnpm/oxfmt.profile.ts` to those root filenames.
The Oxlint configuration owns core, TSDoc, React, and custom style rules in one pass.
Merge its settings into an existing root Oxlint configuration without replacing the target's presets or rules.
Keep relative JavaScript plugin registrations at the top level because Oxlint rejects relative plugin specifiers inside extended configurations.
Preserve both configurations' plugins, overrides, environment, and ignore patterns during the merge.
Use scoped overrides for file-specific policy instead of adding configuration files or repeated lint passes.
The style modules register under the distinct aliases `function-spacing`, `function-comments`, and `test-spacing`.
When adopting this profile over an older one, remove the former `prose-style/no-em-dash` setting and its `jsPlugins` entry together in the authorized config merge.
Preserve independently configured punctuation rules and any plugin file another configuration still loads.
Copy `plugins/` next to the root Oxlint configuration because its `jsPlugins` entries use `./plugins/*.ts` paths.
Copy `rules/` next to `.markdownlint-cli2.jsonc` because its `customRules` entries use `rules/*.ts` paths.
Omit the plugin implementation tests.
For Node, frontend, and React projects, copy the two character-rule tests with their rules.
Keep those tests and their Vitest command together when merging into a target.
Use the profile's `.editorconfig` only for a new editor configuration or an approved bounded merge.
The fragment is a regular source file, not an instruction to overwrite an existing editor configuration.
It does not provide a complete replacement `package.json`.
Copy `package.fragment.json`, `pnpm-workspace.fragment.yaml`, and `tsconfig.fragment.json` as merge guidance only.
Do not copy any fragment over an existing manifest, workspace configuration, or compiler configuration.

## Bounded Manifest Merge

Preserve the target package name, workspaces, package manager, dependency versions, scripts, and unrelated fields.
Review the selected manifest's `check`, `fix`, and `prepare` entries before merging missing commands.
Use the [check commands](#commands) to integrate the selected suites.
If an existing script owns one of these names, preserve it and report the required command substitution.
Do not silently replace an existing native check, formatter, test runner, or build task.
Before adding or upgrading any profile dependency, check the npm registry for its latest stable release compatible with the target's runtime, Oxc plugin API, and lockfile.
Keep existing compatible target pins and lockfile choices.
Store shared versions in `pnpm-workspace.yaml` catalogs and reference them with `catalog:` or the target's named catalog.
Merge missing catalog entries without replacing existing versions or unrelated catalogs.
Preserve existing workspace package globs and unrelated settings when merging `pnpm-workspace.yaml`.
Resolve catalog references from the target's workspace root before running installation.
Merge the `allow-builds.fragment.yaml` entry for esbuild only when the selected Node tooling requires its native binary installation.
Preserve existing build approval policy and review conflicts instead of approving every dependency's scripts.
Do not add direct `oxlint` or `oxfmt` script entries.
Route lint and format execution only through Ultracite.
Add `npm-run-all2` only when the merged scripts use `run-p` or `run-s`.
Use `@oxlint/plugins` for the public context, scope, AST, and plugin types in TypeScript custom plugins.
Use the [Git hook integration](#git-hook-integration) for the script surface.

## API Documentation

For a library with public JavaScript or TypeScript exports, merge `tooling/pnpm/api-docs.package.fragment.json` and `tooling/pnpm/api-docs.pnpm-workspace.fragment.yaml` into the target manifest and catalog.
Use a TypeDoc version compatible with the target's TypeScript version and Node runtime.
Check the selected TypeDoc release's published TypeScript peer range and preserve a compatible target pin.
Copy `tooling/pnpm/typedoc.json` to the project root when no TypeDoc configuration exists, or merge its settings without replacing the target's entry points or other options.
The configuration writes HTML to `build/api-docs` and makes warnings fail the command.
Ignore that generated directory in version control.

TypeDoc discovers entry points from `exports` or `main` in `package.json` when those resolve to the source.
Otherwise set `entryPoints` in the target's `typedoc.json`, or pass the actual public entry points after `pnpm exec typedoc`.
For JavaScript, configure TypeScript's `allowJs` and include the source in the target's `tsconfig.json`.
If the repository compiler project also includes unrelated tooling, pass `--tsconfig` with a documentation project that extends the main configuration and includes the public sources.
For a monorepo, choose the package entry points or TypeDoc's packages strategy according to the target's exports.
Run `pnpm api:docs` after installing dependencies and inspecting the selected entry points.
Fix invalid links and other emitted warnings in the source or target configuration.
Leave missing-comment diagnostics disabled.
The generated site reflects only the selected public entry points.
Review the output for missing public modules.

## Git Hook Integration

Add the compatible Husky catalog entry and development dependency when installing this script surface.
The `prepare` script runs `husky` to install its Git dispatchers.
Copy `pre-commit` and `pre-push` into `.husky/` at the Git root.
Use the hook pair that matches the selected manifest.

| Profiles | Hook source | Command |
| --- | --- | --- |
| Node, frontend, React | `tooling/pnpm/.husky/` | `pnpm check` |
| Gradle, Kotlin, Maven, Go, Rust, uv, shell | `tooling/native/.husky/` | `pnpm hooks:check` |

The native profiles finish Markdown validation before starting the native tools.
They run any separate test step only after the preceding checks pass.
Keep that order in `hooks:check` when merging a native profile.
Copy `tooling/pnpm/.husky/.gitignore` to ignore the generated dispatchers.

Inspect `core.hooksPath`, existing Git hooks, and any existing `prepare` command before installation.
Merge an existing lifecycle command explicitly and preserve its behavior.
Resolve an existing hook manager's ownership before installing Husky instead of creating competing dispatchers or overwriting hooks.
In a monorepo, keep one hook owner at the Git root and compose the selected package checks through that owner's scripts.
Do not install independent Git dispatchers in each package.
After merging, run `pnpm install` and `pnpm prepare` at the selected root.
Verify actual Git commit and push invocations in a disposable repository, including a failing check that blocks each operation.
Manual script execution alone does not prove hook installation.

The root configuration extends the target-installed Ultracite Oxc core preset and preserves `core.env` and `core.ignorePatterns`.
The profile checks dynamic `require` calls across modules and rejects static `require` imports in `.ts`, `.tsx`, and `.mts` files.
Keep CommonJS entry points in their own scope when merging these checks.
For Playwright projects, apply `playwright/missing-playwright-await` only to files the Playwright runner collects.
Leave `includePageLocatorMethods` disabled where synchronous DOM methods such as `element.click()` share locator method names.
Check an unawaited assertion, an awaited assertion, and a synchronous DOM call before extending the scope.
Explicit JS-plugin aliases let the self-contained style modules run together without a namespace collision.
The blank-line rule checks physical blank lines inside executable function bodies.
The inline-comment rule diagnoses explanatory comments and preserves declaration documentation, required directives, and license markers.
The sibling-spacing rule requires one blank line between adjacent test, suite, or lifecycle registrations at the top level or inside a direct suite callback.
It follows named imports from `node:test`, Vitest, Jest globals, and Bun, plus the default `node:test` import.
Import aliases, simple `const` aliases, TypeScript assertions, and awaited calls retain the original binding.
Type-only imports provide no registration evidence, and a type alias alone does not shadow a runtime value.

For `node:test`, the rule recognizes `describe` and `suite`, `test` and `it`, and the four hooks `before`, `after`, `beforeEach`, and `afterEach`.
Node tests and suites support `only`, `skip`, `todo`, and `expectFailure`.
The other runners retain `only`, `skip`, `concurrent`, `sequential`, and direct `each` calls.
Vitest also supports `suite`, `aroundEach`, `aroundAll`, `todo`, `test.fails`, `it.fails`, and suite shuffling.
Its `skipIf` and `runIf` calls can precede `each` or `for`, which accept both calls and tagged templates.

Global names, namespace calls, unknown factories, shadowed bindings, ordinary callbacks, and gaps containing comments remain outside the registration-spacing diagnostic.
Required directives between registrations stay intact because moving them can change their target.
The built-in test-padding rule supplies padding around test calls but does not express this exact sibling lifecycle and proven-binding contract, so the AST-aware diagnostic handles it without an automatic fix.
The inline-comment rule exempts recognized type-checking and tool directive comments, including lint, formatting, and coverage controls.
The TSDoc plugin checks [multiline delimiters](../languages/typescript.md#exports-and-tsdoc) on existing blocks.
It does not require a comment on any declaration.
JavaScript checks validate names and types on supplied JSDoc tags without requiring prose.
TypeScript checks reject unused `@ts-expect-error` directives and prohibit `@ts-ignore` and `@ts-nocheck`.
Descriptions on `@ts-expect-error` directives are optional.
The custom plugin API is alpha and must be checked against the target Oxlint version before updates.
Markdownlint support is a common shared capability installed at the target project root.
Merge the canonical `.markdownlint-cli2.jsonc` from this profile into an existing target configuration, or create it when none exists.
The source schema path resolves the installed dependency from the repository root.
When merging the configuration manually, set `$schema` to `./node_modules/markdownlint-cli2/schema/markdownlint-cli2-config-schema.json` relative to the target root.
The baseline configurator makes that adjustment when creating the target configuration.
The profile registers and enables `docs/prose-format`, `docs/no-box-drawing`, and `docs/no-em-dash` in this configuration.
`docs/prose-format` reports sentence joins in headings, paragraphs, and table cells.
`docs/no-box-drawing` reports the first U+2500 through U+257F character per line, including code, with its UTF-16 source column.
`docs/no-em-dash` reports em dashes in paragraphs, lists, and GitHub alerts.
`docs/table-separators` requires exactly three hyphens in the delimiter row that follows a table header, allows alignment colons, and skips fenced code, data rows, licenses, and documents marked as generated.
The shared Markdown rules recognize generated flags in frontmatter and generated-file HTML comments starting within the first five lines, including `@generated` and `Code generated` headers.
Exclude unmarked generator output through the target’s Markdownlint ignore configuration.
`docs/no-relative-skill-links` reports relative `SKILL.md` destinations in authored links and reference definitions.
Ordinary reference links and absolute URLs remain valid.
The link rule classifies external targets from the raw destination and removes query or fragment data before comparing paths.
It normalizes only ASCII unreserved percent escapes once, following [RFC 3986 Section 6.2.2.2](https://www.rfc-editor.org/rfc/rfc3986.html#section-6.2.2.2).
Reserved delimiters such as `%2F`, `%3A`, `%3F`, and `%23` stay encoded.
Control bytes, non-ASCII bytes, and malformed escapes stay literal.
HTML character references, backslash escapes, and recursive percent decoding remain outside the normalization.
The rule never rewrites links or reported source ranges.
These two authored-prose rules use separate rule files and share `markdown-prose.ts` for token, quotation, and document protections.
The punctuation rule checks visible prose, while the link rule inspects destination tokens without treating them as prose.
The `docs/no-em-dash` and `docs/no-relative-skill-links` rules preserve code, frontmatter, quotations, and generated or licensed documents without automatic fixes.
The Sinon repository enables these two rules only for Harness content, while the portable profile enables them for installed projects.
Copy that directory alongside the config so the `customRules` paths resolve.
The profile-owned `ignores` entry excludes `node_modules` even when a fresh target has no `.gitignore`.
Retain the target's existing ignore configuration when merging.
Do not copy the root-only custom rule paths from other repositories.
The Sinon repository loads the canonical box-drawing rule across the repository and scopes the em-dash rule to Harness content.
Add `markdownlint-cli2` as a development dependency and `check:markdownlint-cli2` plus `fix:markdownlint-cli2` script entries through the manifest merge above.
The `check:markdownlint-cli2` task runs the plain `markdownlint-cli2` command.
The `fix:markdownlint-cli2` task adds `--fix`.
The selected target runtime must support loading the profile's TypeScript custom rules natively.
Both resolve configuration and globs from the config file.
The `check:typescript-scripts` task runs the TypeScript script `scripts/check-typescript-scripts.ts` and reads its path allowlist.
The profile test in `tooling/pnpm/config.test.ts` and the two copyable character-rule tests are TypeScript.

### Sensitive-Content Export

Use `sinon/rules/no-sensitive-content` for the opt-in, diagnostic-only Markdownlint rule.
The private Sinon package exports JavaScript generated from `tooling/pnpm/rules/no-sensitive-content.ts`.
Run `pnpm fix:sensitive-content` after changing the canonical rule.
The packaged rule loads as native ESM without a TypeScript loader or runtime dependency.
Node.js 24 does not strip types from a regular installation under `node_modules`.
The root's `0.0.0` version enables packaging and does not identify an npm registry release.
Install from a named Sinon branch containing this export, preserving the target's package manager and dependency policy.

```sh
pnpm add --save-dev "sinon@git+https://github.com/ririnto/sinon.git#main"
```

Git dependencies retain the root's existing `prepare: husky` lifecycle and install its development dependencies during preparation.
pnpm can reject preparation with `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` until the consumer explicitly approves that dependency.
Review the resolved candidate and approve only its exact package key through the consumer's native `allowBuilds` policy.
Use the candidate-specific key reported by pnpm rather than granting wildcard or global trust.
Preserve existing approvals and all other security checks.
The downstream owner retains this approval decision.
Normal Git dependency installation was verified with pnpm `11.28.2` and `12.15.0` on Node.js `24.22.1`.
The source package retains its declared Node.js engine range and pnpm version for preparation.

Merge these entries into the consumer's existing `.markdownlint-cli2.jsonc`, preserving its other rules, globs, and ignores.

```json
{
  "config": {
    "sensitive-content": true
  },
  "customRules": ["sinon/rules/no-sensitive-content"]
}
```

Keep the consumer's existing Markdownlint CLI2 dependency and check command.
Run `pnpm exec markdownlint-cli2` through its normal configuration.
Package subpath loading and CLI2 diagnostics were verified with Markdownlint CLI2 `0.24.2` and Markdownlint `0.42.2`.
Keep an existing consumer implementation until the exported rule passes its complete applicable current Markdown corpus and security controls.
Remove the superseded local implementation and loader entry together during the consumer's authorized migration.
The portable profile and Sinon root do not enable this rule automatically.

The rule keeps the `sensitive-content` identifier, `security` tag, and `parser: none` contract.
It checks Markdownlint-provided lines, including prose, inline code, indented code, and fenced code.
Markdownlint preprocesses frontmatter and HTML comments before invoking the rule, so their content is outside this coverage.
Each affected line receives one generic diagnostic without a value, context excerpt, range, or fix.
Applying Markdownlint fixes leaves the input unchanged for this rule.

Credential patterns cover Telegram tokens, GitHub tokens, AWS access keys, Google API keys, Slack tokens, bearer credentials, and `sk-` keys.
The first matching credential assignment on each line is checked for a value of at least 20 supported characters.
Assignment names include token, API key, secret, password, private key, and access key forms.
Values containing recognized example, sample, replacement, placeholder, changeme, or your-token markers are treated as assignment placeholders.
Those markers do not exempt independent token, path, or hash matches on the same line.
Home-path patterns cover Unix and Windows user directories, preserving the exact macOS Shared and Guest directory exceptions.
Relative paths and portable home-variable examples remain valid.
Hash patterns cover hexadecimal Git URL identifiers, labelled Git or file hashes, and bare 40- or 64-character hexadecimal identifiers.

These are bounded lexical heuristics, not validation of credential validity, filesystem identity, or secret completeness.
Short, encoded, unfamiliar, or differently delimited values can escape detection.
A placeholder assignment before another assignment on the same line can mask the later assignment.
Public hashes, incidental hexadecimal identifiers, and placeholder-like real values can be misclassified.
Review diagnostics and validate every target corpus before adoption without weakening existing security checks.
Passing establishes only that the supported patterns were absent from the supplied lines.

## React Effect Policy

`oxlint.config.ts` owns the custom direct-effect policy and maintained upstream React checks alongside the base rules.
The [rule mapping](lint-rule-mapping.md) records exact IDs, upstream comparisons, and consumer migration boundaries.
Projects using React directly or through framework dependencies consume this same configuration through Ultracite.
The shared Node profile also installs it because source-proven matching leaves unrelated code outside the custom diagnostic.
Merge all policy into the target's root configuration, preserving target-specific scope through overrides.
For previously split style configurations, migrate their rules to the explicit aliases, update check and fix scripts, and remove obsolete configurations after checking their consumers.
For an existing React-effect pass, migrate any target-owned rules and settings that the merged base still needs.
Update or remove the obsolete `ultracite:check:react-effects` script and its references to `oxlint.react-effects.config.ts`, preserving unrelated commands.
Remove the old configuration only after confirming no retained command references it.

The configuration registers `eslint-plugin-react-hooks` with the supported `jsPlugins` object alias.
Its `name` is `react-hooks-js`, and its `specifier` is `eslint-plugin-react-hooks`.
Declare `eslint-plugin-react-hooks` through the supplied dependency and catalog fragments.
Keep compatible Oxlint, Ultracite, and Oxc type dependencies from the shared profile.
Oxlint loads these rules inside Ultracite without a separate ESLint invocation or wrapper.
The shared override lists the core plugins and `react` together to limit native React checks to the selected rules.
If the target already extends `ultracite/oxlint/react`, verify the three native diagnostics in the [mapping](lint-rule-mapping.md#oxlint-policies) before copying the override.
Omit the override when the preset supplies all three checks.
Keep the JS alias and direct-effect check in either case.
Check overlapping overrides with a missing JSX key to detect unintended changes in React coverage.

`react-effects/no-direct-use-effect` reports calls proven to originate from React's runtime export.
The self-contained `plugins/no-direct-use-effect.ts` has the same identity and behavior in the standalone Sinon distribution and this profile.
Supported imports include named, default, namespace, string-named, and aliased forms.
Property access supports identifier properties and computed string-literal keys, including optional calls.
The resolver follows `const` aliases, `useEffect` destructuring, and unshadowed `require("react")` calls.
For a namespace import such as `import * as R from "react"`, it also recognizes `R.default.useEffect`.
A type declaration with the same name as an imported hook leaves that value binding intact.
Type-only imports, unrelated hooks, local shadowing, Preact imports, and unresolved globals supply no runtime React origin proof.
File extensions and unrelated React imports do not establish the called binding's origin.

Mutable aliases, dynamic imports, cross-module re-exports, template-literal keys, runtime-computed properties, and call/apply indirection remain outside this source-local analysis.
Auto-imported globals need target-specific import evidence rather than filename heuristics.
The rule reports diagnostics without fixes because replacing effects can change lifecycle timing and cleanup.
The [mapping](lint-rule-mapping.md#oxlint-policies) records upstream fixture results and compiler coverage limits.
The custom call diagnostic covers a separate requirement from the upstream checks.

The shared check and fix commands each run once, without additional formatter-writing passes.
Sinon runs `ultracite check` once from the repository root across scripts, tests, and Harness tooling.
The standalone workspace sample and Storybook fixtures use their own installed consumer dependencies through `check:network:consumers`, rather than the publishing repository's Node-only types.
Oxlint applies type checking from the project root only, so the nested Harness configuration inherits that mode while adding its rules.
Both configurations register the same React effect module from the Harness profile.
The root `.eslintignore` excludes independently checked consumer sources from the default lint pass.
The repository formatter applies to both pnpm tooling and sample sources.
The sample materializer activates `oxlint.config.sample.ts` and `oxfmt.config.sample.ts` only in the copied workspace.
Each consumer runs the same bare command from its own directory.
Verify both positive and negative target fixtures before claiming consumer adoption.

## Return Values

A guard can use a bare `return` when the function returns no value.
Let execution reach the end after the last operation.
When another branch returns a value or a cleanup callback, use `return undefined` if the contract calls for an explicit fallback.
Oxlint 1.97.0 cannot exclude return statements alone from `unicorn/no-useless-undefined`.
The JavaScript and TypeScript override disables that rule because it rejects explicit fallbacks in inferred functions where `typescript/consistent-return` rejects omission.
Keep the missing-return checks active and verify both inferred and declared return types.

## Type-Aware Promise Checks

Install the profile's compatible `oxlint-tsgolint` development dependency alongside Ultracite.
Run the profile check against the target TypeScript configuration to verify that it reports unhandled promises.
The regression fixture invokes the installed Ultracite and checks that normal fixes preserve `void` expressions.
The core preset permits standalone `void` statements.
The profile sets `eslint/no-void` to `["error", { allowAsStatement: false }]` to reject the operator in both statements and expressions.
The independent `typescript/no-floating-promises` check uses `ignoreVoid: false` so a discarded Promise still reports an unhandled rejection risk.
A rejection handler satisfies the Promise check even when the surrounding `void` still fails the operator check.
Use the [common async policy](../rules.md#code-rules-common-to-all-languages) to choose who waits for completion and handles rejection.
The consumer gate installs standalone dependencies before checking unchanged generated configurations and HTML and React stories in their target projects.
The [compiler check](#type-checking) runs independently of Ultracite.
Use the target's real TypeScript project configuration and verify type-aware execution before relying on this diagnostic.
The tested backend contract is documented in the [Oxlint rule implementation](https://github.com/oxc-project/oxc/blob/oxlint_v1.97.0/crates/oxc_linter/src/rules/typescript/no_floating_promises.rs) and the [Ultracite command implementation](https://github.com/haydenbleasel/ultracite/blob/ultracite%408.3.2/packages/cli/src/commands/check.ts).

## TypeScript Strictness Merge

Select the base for the target's actual TypeScript runtime or framework: `@tsconfig/node-lts` for Node, `@tsconfig/vite-react` for Vite React, `@vue/tsconfig/tsconfig.dom.json` for browser Vue, `@tsconfig/react-native` for React Native, and `@tsconfig/next` for Next.
Install the selected base as a target-owned development dependency and add its version to the target's pnpm catalog.
Keep the Node runtime version independent of the TypeScript base package's version.
Select `--typescript-profile` for TypeScript projects.
JavaScript-only projects receive a non-emitting configuration for type-aware linting and omit the compiler check.
The configurator applies the strictness fragment while omitting options already supplied by the base.
When a profile emits JavaScript, TypeScript rewrites relative TypeScript import extensions so the emitted modules still resolve.
The React Native profile uses `module: preserve` and bundler resolution so Metro can handle mixed module syntax and the bundled Node scripts can use `import.meta`.
Next source includes and the Vite build-info path are target-relative.
The Vue profile selects TypeScript 6 through a named catalog for compatibility with Vue language tooling.
When the React baseline uses the Vue TypeScript profile, React TSX files need a `/* @jsxImportSource react */` directive so TypeScript uses React JSX types while Vue files retain Vue JSX types.
The generated Storybook configuration transforms JSX with the Vue runtime by default and honors the React directive.
This setting applies to Storybook, not to the target application’s Vue build.
Install the target framework and required framework types separately, and verify compatibility with the selected TypeScript version.

Inspect each project's effective settings with `pnpm exec tsc --showConfig` and identify its consumers before migrating `extends` to the selected base.
Preserve required target behavior with justified overrides, including source paths, module and runtime settings, and types.
Merge missing flags from `tsconfig.fragment.json` after checking their compatibility with the target and chosen base, and report genuine conflicts.
Recursive includes cover source files and hidden tooling directories without listing individual files.

### Type Checking

Run `pnpm check:typecheck` after merging and report new diagnostics without editing unrelated source.
For a single project, call its compiler directly.
Set `noEmit` in the check configuration when the project does not need emitted files.
Use `tsc` when the project already sets or inherits `noEmit`.
Keep build outputs and framework-specific checks intact.

The Node TypeScript profile runs `tsc --project tsconfig.check.json` for checks.
This configuration inherits the build settings and disables output so plain `tsc` can still build JavaScript in `dist/`.
Next inherits `noEmit` and uses `tsc --incremental false` to leave the build cache untouched.
The other framework profiles inherit `noEmit` and use `tsc` for their TypeScript inputs.
Provide the framework and test runner declarations needed by those inputs, including React Native and Jest types for the React Native base.

For independent projects, use `run-p check:typecheck:*` and one `check:typecheck:<scope>` command per project.
Preserve the build order of projects that depend on emitted declarations or project references.

## Commands

Run `pnpm install` after a dependency change.
Set `check` to `run-p check:*` and run `pnpm check` from a Git checkout.
The wildcard selects one level, so each parent runs its own children.
Run independent checks in parallel and reserve `run-s` for required ordering.
The Node, frontend, and React profiles include `pnpm check:test` for the installed Markdown rule tests.
Vitest searches only `rules/`, leaving application suites to their own runners.

For multiple suites, set `check:test` to `run-p check:test:*` and give each suite one `check:test:<scope>` entry.
Call the runner directly in each entry.
Keep prerequisites with the suite that needs them so `pnpm check:test:<scope>` also works on a clean checkout.
Use a single `check:test` command for one runner and omit it when no tests apply.
Keep optional commands outside the default wildcard.

Run `pnpm fix` within the authorized source-edit scope.
The custom style policies remain diagnostic-only while supported native fixes and formatting run through the same command.

## Runtime And CI

Select the development runtime from the target's manifest and explicit requirements.
Check tool and custom plugin compatibility before changing the target's selected runtime.
Keep source execution requirements separate from development dependency engine requirements.

Pin pnpm through the target's `packageManager` field.
The GitHub catalog uses `actions/setup-node` to read the Node.js version from `package.json`.
The catalog uses `pnpm/action-setup` to install the pnpm version declared in the same manifest.
The GitLab catalog uses the official Node.js 24 image.
It reads the pnpm version from `packageManager`, installs it into a temporary directory with npm, and adds that directory's executable path to the job's `PATH`.
The bootstrap uses npm's registry integrity metadata for the download and discards any integrity suffix from `packageManager`.
The job checks `pnpm --version` against the manifest before installing workspace dependencies.
Adapt working directories and image pins to the target's existing CI requirements.
Each catalog runs one `pnpm install --frozen-lockfile` followed by the target's `pnpm check` script.
Require a committed lockfile for a frozen installation.
Replace the install mode only for an authorized dependency update job or an explicit target requirement.
Run a separate application test job only for suites outside `pnpm check`.
Include the [compiler check](#type-checking) in `pnpm check` for TypeScript projects so CI runs it once.
Existing CI jobs and package scripts take precedence over these catalog entries.

## Source Profile Version Evidence

The source profile catalog fragments carry the selected version ranges.
Each target selects its own pnpm version.
The source-profile fragments are synchronized from the Sinon root catalog before publication.
The root `pnpm-workspace.yaml` catalog, `package.json`, and `pnpm-lock.yaml` own installed root tool versions.
Verify Ultracite upgrades against its selected-version source and supported Oxlint, Oxfmt, and plugin APIs.
The target owns final dependency versions through its manifest and lockfile.
The fragment's catalog ranges are source-profile evidence, not mandatory target pins.
Check npm before merging them.
