---
metadata:
  reference:
    Markdownlint CLI2 overrides:
      version: v0.24.2
      url: https://github.com/DavidAnson/markdownlint-cli2/blob/v0.24.2/README.md#markdownlint-cli2jsonc
    Node.js disposable directories:
      version: 24.x
      url: https://nodejs.org/docs/latest-v24.x/api/fs.html#fspromisesmkdtempdisposableprefix-options
    Oxlint type-aware linting:
      url: https://oxc.rs/docs/guide/usage/linter/type-aware.html
    pnpm install:
      url: https://pnpm.io/cli/install
    Storybook CLI:
      url: https://storybook.js.org/docs/api/cli-options
---

# Verify A Change

Run commands from the repository root unless a command selects a package directory.
Use the Node.js range and pnpm pin in [`package.json`](../package.json).
Install with `pnpm install --frozen-lockfile` and run the independent repository checks with `pnpm check`.
Use `pnpm ci:all` for the complete gate including network checks.
The complete gate needs registry and release access, `java`, `javac`, and `jar` on `PATH`, and the Go version declared in `go.mod`.
The Java launcher tests compile a JVM agent, the Promtool models use the locked TLC distribution, and the shell check runs Go-managed Task and shfmt.

Run `pnpm fix:versions` after changing the root Node.js engine range or catalog to update the self-contained plugin snapshots.
The complete gate checks those snapshots for drift.
Each installed target owns its resulting manifest and catalog independently.

Harness fixtures use the profile's own pnpm version, which can differ from the root version.
Invoke pnpm directly so it selects each fixture's `packageManager` pin.
Consumer checks need package registry access when the local store lacks a dependency.
They install and build in disposable directories rather than modifying checkout files.
Package managers may populate their shared download caches.
The network lane runs the full root dependency audit and the design check in both installed renderer profiles.
The [design CLI build](../.github/workflows/design-cli.yaml) reproduces the private archive from the upstream version bump and compares it with the shipped bytes.
Once npm publishes a corrected official build, switch the catalog back to that release and remove the temporary archive, packaging workflow and installer copy together.
For a single Markdown file, pass `--no-globs` to suppress the configured repository-wide input: `pnpm exec markdownlint-cli2 --no-globs docs/verification.md`.

## Choose The Relevant Check

| Changed surface | Command | Observable evidence |
| --- | --- | --- |
| Java launcher and Lombok discovery | `pnpm check:test plugins/java/tests` | Shell probes exercise project discovery, and compiled JVM agents verify launcher arguments and options. |
| Harness installation, profiles, and custom lint rules | `pnpm check:test rules plugins/harness/tooling/pnpm plugins/harness/tests` | Materialized configurations, hook entry points, and lint diagnostics run against temporary consumer projects. |
| Specification commands | `pnpm check:test plugins/spec-driven-development/tests` | Command fixtures exercise frontmatter queries, validation, links, filtering, and diagram generation. |
| Promtool release verification and process handling | `pnpm check:test plugins/observability-assets/tests/promtool` | Shell probes exercise integrity checks and child-process behavior. |
| Promtool lifecycle models | `pnpm check:promtool` | TLC checks bounded download and child lifecycle models. |
| Prometheus rule examples | `pnpm check:network:promtool-fixtures` | The verified official executable checks the limits and runs their expected alert cases. |
| TypeScript source | `pnpm check:typecheck` | The root, GitHub and formal verification projects pass without emitting files. |
| Source lint, formatting, and React effect policy | `pnpm check:ultracite` | Root source and Harness tooling pass their configured lint and formatting checks, including the React effect policy. |
| Independent workspace and Storybook consumers | `pnpm check:network:consumers` | All samples install from frozen lockfiles, the pnpm workspace runs its tests, and both renderers accept valid stories and reject invalid ones. |
| Markdown and skill prose | `pnpm check:markdownlint-cli2` | Markdown files satisfy the configured prose and structure rules. |

The pnpm sample packages and Storybook stories use dependencies that only their installed projects provide.
Run `pnpm check:network:consumers` to type-check and lint these files in their own projects.

The root [package scripts](../package.json) own command composition.
`pnpm check` runs each single-level `check:*` script once in parallel, including one unsharded Vitest run.
Nested scripts such as `check:catalog:report` and individual model commands remain available separately.
Run `pnpm check:typecheck:root`, `pnpm check:typecheck:github` or `pnpm check:typecheck:formal` to check one TypeScript project.
`pnpm ci:all` runs the same checks in the CPU, light and unit lanes alongside `pnpm ci:network`.
Use this schedule to limit concurrent CPU work.
The CPU lane runs Ultracite, `check:typecheck`, TLC and the statechart check in sequence.
The network lane audits dependencies before starting the three independent consumers and waits for all of them before checking Promtool fixtures.
Local hooks run only `pnpm hooks:check`, without shfmt or the test suite.
CI runs the same lanes on separate runners and distributes unit test files with Vitest's `--shard` option.
See [Copy Markdownlint rules](copy-markdown-rules.md) for the copyable sources and loader checks.
The [Harness pnpm reference](../plugins/harness/docs/tools/pnpm.md) explains differences between root checks and installed profile checks.
The [state-machine inventory](state-machines.md) maps maintained lifecycles to their source and verification.
The [formal verification package](../.claude/skills/formal-verification/SKILL.md) records model assumptions and source mappings.
Run `pnpm check:promtool` to check both models, or use the root `check:promtool:download` and `check:promtool:child` scripts individually.
The [formal verification package](../.claude/skills/formal-verification/package.json) owns the model and chart commands and their dependencies.
The [Observability Assets manifest](../plugins/observability-assets/package.json) owns the fixture command and the Promtool release pin.
TLC checks the finite models without network access and removes its temporary state files after each run.
The models supplement runtime tests and the downloaded executable check.
They do not prove network cancellation, operating-system behavior, or source equivalence.

## Exercise The Consumer

After catalog edits, validate the Claude marketplace:

```sh
claude plugin validate .
```

For specification tooling, exercise the bundled valid tree through the shipped CLI:

```sh
node --import tsx plugins/spec-driven-development/skills/spec-driven-development/scripts/sdd.ts validate plugins/spec-driven-development/skills/spec-driven-development/references/examples/valid-spec-tree/spec
```

For API documentation integrations, run the relevant native fixtures with the tools described by each profile available on `PATH`:

```sh
sh plugins/harness/tests/fixtures/api-docs/verify.sh
python3 plugins/harness/tests/fixtures/jvm-documentation/verify.py
HARNESS_GO_DOCS_TEST=1 pnpm exec vitest run plugins/harness/tests/go-doc-generation.test.ts
```

The first fixture installs its temporary Node and dependencies and needs Cargo and uv.
The JVM fixture is verified with JDK 21 and needs Gradle, Maven, and dependency access.
The Go fixture needs Go and dependency access for the pinned tools.
The [native consumer workflow](../.github/workflows/native-consumers.yaml) runs the documentation, Go workspace and shell fixtures on GitHub for every pull request or manual dispatch.
These fixtures generate documentation and exercise diagnostic failures.
The default Go test run skips the external-tool checks.

For Go workspace changes, run the native integration fixture:

```sh
HARNESS_GO_WORKSPACE_TEST=1 pnpm exec vitest run plugins/harness/tests/go-workspace.test.ts
```

The fixture needs Go and dependency access for the pinned Task tool.

For shell profile changes, run the native integration fixture:

```sh
HARNESS_SHELL_PROFILE_TEST=1 pnpm exec vitest run plugins/harness/tests/shell-profile.test.ts
```

The fixture needs Go and access to the pnpm and Go dependencies.
It registers Task and shfmt in the consumer root module and runs the package check and fix against tracked shell files.
It runs both Husky hooks and the GitHub and GitLab template commands locally before and after the fix.

After changing packaged plugin content, run the host validator in that package, for example:

```sh
cd plugins/java
claude plugin validate .
```

These checks establish source and package behavior within their fixtures.
Harness tests substitute native build commands where needed, so they do not establish a target application's Gradle, Maven, or Go build.
Markdown checks do not establish skill selection or model adherence.
For those outcomes, use the affected package's runtime instructions and observe the requested behavior in the target host or application.

## Record The Result

Report the command, exit status, observed result, and any unmet prerequisite.
Keep failed and unrun checks visible alongside passing checks.
For a defect, retain the failing reproduction and rerun the same input after the fix.
Describe fixture substitutions and untested host behavior so reviewers can judge the evidence without replaying the run.
