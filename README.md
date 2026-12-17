---
description: >-
  Repository overview for the Sinon Claude Code and Codex plugin marketplace, including structure, marketplace layout, and publishing model.
metadata:
  reference:
    OpenAI skills:
      url: https://learn.chatgpt.com/docs/build-skills.md
    OpenAI plugin packaging:
      url: https://developers.openai.com/plugins/build/plugins.md
    OpenAI hooks:
      url: https://learn.chatgpt.com/docs/hooks.md
    Codex plugin loading:
      version: 2026-10-31 main branch
      url:
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/utils/plugins/src/plugin_namespace.rs
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/core-plugins/src/loader.rs
    Codex plugin updates:
      version: 2026-10-31 main branch
      url:
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/core-plugins/src/marketplace_upgrade.rs
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/core-plugins/src/manager.rs
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/core-plugins/src/store.rs
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/hooks/src/engine/plugin_fingerprint.rs
        - https://raw.githubusercontent.com/openai/codex/main/codex-rs/hooks/src/engine/plugin_trust.rs
    Claude plugin marketplaces:
      url: https://code.claude.com/docs/en/plugins/marketplace-reference.md
    Herdr agent skill:
      url: https://herdr.dev/docs/agent-skill/
    Claude plugin components:
      url:
        - https://code.claude.com/docs/en/plugins/manifest-reference.md
        - https://code.claude.com/docs/en/plugins/cli-reference.md
        - https://code.claude.com/docs/en/plugins/loading.md
        - https://code.claude.com/docs/en/plugins/troubleshooting.md
    Claude skill frontmatter:
      url: https://code.claude.com/docs/en/skills.md
    Claude subagent frontmatter:
      url: https://code.claude.com/docs/en/sub-agents.md
---

# Sinon

Sinon is a plugin marketplace for Claude Code and Codex.
It publishes curated local plugins and selected external plugins.

Plugins under `plugins/` are maintained by Sinon.
Selected external plugins remain maintained in their upstream repositories.
Maintain both host catalogs independently and keep their shared entries consistent.
Each local plugin that Codex should list provides a native Codex manifest, and a local plugin without one stays Claude-only.
A package with a native manifest that the Claude catalog omits is listed only in the Codex catalog.
Claude Code uses a local `.claude-plugin/plugin.json` manifest when a package provides one and otherwise its marketplace entry.

## Plugin Layout

Each host reads its own plugin metadata:

- `.codex-plugin/plugin.json`: native Codex plugin manifest.
- `.claude-plugin/plugin.json`: native Claude Code plugin manifest.
- `.claude-plugin/marketplace.json`: Claude plugin entries and metadata.

Codex discovers shared skills from `skills/` and reads the MCP file selected by its manifest.
For host-specific MCP settings, follow the [Codex manifest](plugins/lean/.codex-plugin/plugin.json) and [Claude Code configuration](plugins/lean/.mcp.json) in the Lean package.
Root `plugin.json` files are excluded because recognized Agent Plugin manifests shadow native manifests and skip hooks in the Codex main branch as of 2026-10-31.
Claude Code discovers shared skills, agents, LSP configuration, and hooks from their default package paths.
Claude-specific agents and LSP configuration retain their host contracts.

Optional assets live beside the manifest at the plugin root.
Common plugin assets include:

- `README.md`.
- `skills/`.
- `agents/`.
- `hooks/`.
- `settings.json`.
- Executable `bin/`.

Use each plugin's `README.md` for its runtime surfaces and scope.
Portable skills follow OpenAI's task-focused authoring guidance, while Claude marketplace entries retain Claude's component contract.

## Standalone Oxlint Policy

`plugins/no-direct-use-effect.ts` is a self-contained Oxlint module, not an agent marketplace package.
Copy it into the target's `plugins/` directory, register `./plugins/no-direct-use-effect.ts` in `jsPlugins`, and enable `react-effects/no-direct-use-effect`.
Merge the aliased React Hooks and native Oxlint diagnostics from the same configuration when the target needs those checks.
Run `pnpm exec ultracite check` with compatible target dependencies.
The [Harness pnpm profile](plugins/harness/docs/tools/pnpm.md#react-effect-policy) provides the same module and installation wiring.
The [upstream mapping](plugins/harness/docs/tools/lint-rule-mapping.md) records retained semantics, replacements, and consumer migration limits.

## Development

Use the [contribution guide](CONTRIBUTING.md) for issues, pull requests, writing rules, and commit evidence.
The [verification map](docs/verification.md) lists the setup and check commands and selects focused checks with their evidence limits.

## Promtool Statecharts

Run `pnpm fix:statecharts` to regenerate both SVGs from the checked-in Mermaid sources.

### ChildLifecycle

The chart shows how process signals are forwarded and how child closure, errors, and cleanup determine the reported result.

![ChildLifecycle statechart](.claude/skills/formal-verification/references/child-lifecycle/ChildLifecycle.svg)

### DownloadLifecycle

The chart shows how the two asset downloads return on success or request cancellation and settle before reporting the first failure.

![DownloadLifecycle statechart](.claude/skills/formal-verification/references/download-lifecycle/DownloadLifecycle.svg)

## Current Plugins

The following local plugins are listed in both marketplace catalogs, except where a package README names a single host.
For full descriptions, runtime surfaces, and scope notes, see each plugin's own `README.md`.

- [agent-browser](./plugins/agent-browser/README.md)
- [agent-desktop](./plugins/agent-desktop/README.md)
- [codegraph](./plugins/codegraph/README.md)
- [ddgs](./plugins/ddgs/README.md)
- [document-creator](./plugins/document-creator/README.md)
- [harness](./plugins/harness/README.md)
- [java](./plugins/java/README.md)
- [jvm](./plugins/jvm/README.md)
- [kotlin](./plugins/kotlin/README.md)
- [lean](./plugins/lean/README.md)
- [netty](./plugins/netty/README.md)
- [observability-assets](./plugins/observability-assets/README.md)
- [reactor](./plugins/reactor/README.md)
- [spec-driven-development](./plugins/spec-driven-development/README.md)
- [spring](./plugins/spring/README.md)
- [tlaplus](./plugins/tlaplus/README.md)

## External Plugins

Sinon selects external plugins through its marketplace catalog.

- [clear-writing](https://github.com/ririnto/clear-writing): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the writing skill and version.
  Install it as `clear-writing@sinon` in either host.
- [codex-app-server](https://github.com/ririnto/codex-app-server) is available only in the Claude Code catalog.
  The upstream repository owns the MCP runtime, thread-control skill, monitor, checks, and release version.
  Install it with `claude plugin install codex-app-server@sinon`.
- Both hosts install [Herdr](https://github.com/herdrdev/herdr) from its upstream repository.
- [stop-slop](https://github.com/hardikpandya/stop-slop): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the prose skill, its MIT license, and its version.
  Install it as `stop-slop@sinon` in either host.
- [workgraph](https://github.com/ririnto/workgraph): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the runtime, Skills, and version.

## Registering This Marketplace in Claude Code

Register the Git repository or a local checkout so Claude Code can resolve relative paths in the catalog.
An HTTP link to the catalog alone omits the plugin files.

### Interactive registration

Choose one source.
For a local checkout, run the following command.

```sh
claude plugin marketplace add /path/to/sinon
```

To follow the published marketplace, use the Git URL.

```sh
claude plugin marketplace add https://github.com/ririnto/sinon.git
```

Choose a name from the [catalog](.claude-plugin/marketplace.json) and run `claude plugin install <name>@sinon`.
For Lean, run the following command.

```sh
claude plugin install lean@sinon
```

### `~/.claude/settings.json`

To register Sinon through settings, merge `extraKnownMarketplaces` into your existing file.
Include `enabledPlugins` only if you want the example plugin enabled by default.

```json
{
  "$schema": "https://json.schemastore.org/claude-code-settings.json",
  "extraKnownMarketplaces": {
    "sinon": {
      "source": {
        "source": "git",
        "url": "https://github.com/ririnto/sinon.git"
      }
    }
  },
  "enabledPlugins": {
    "java@sinon": true
  }
}
```

For a local checkout, replace only the `source` object under `extraKnownMarketplaces.sinon`.

```json
{
  "source": "directory",
  "path": "/path/to/sinon"
}
```

To try a local plugin without registering the marketplace, point Claude Code at its directory.

```sh
claude --plugin-dir /path/to/sinon/plugins/java
```

## Registering This Marketplace in Codex

Add the repository marketplace and install a plugin with the supported Codex CLI:

```sh
codex plugin marketplace add https://github.com/ririnto/sinon.git
codex plugin list --available --marketplace sinon
codex plugin add tlaplus@sinon
```

For a local checkout, use `codex plugin marketplace add /path/to/sinon`.
Choose another plugin by replacing `tlaplus` with its name in the [Codex catalog](.agents/plugins/marketplace.json).

Install plugins through the Codex plugin browser when using the desktop app.
Review any requested hooks before starting a new session.
See each package README for runtime requirements and host-specific capabilities.

## Migrate an Existing Tool Installation

The Sinon IDs for Agent Browser, Agent Desktop, CodeGraph, and DDGS dropped the `-plugin` suffix.
Updating the old ID does not rename it.
Refresh the [marketplace](#update-installed-plugins), then remove or disable the old installation in its original scope before installing the replacement.
For example, use the command for your host to retire the old DDGS registration.

- Codex uses `codex plugin remove ddgs-plugin@sinon`.
- Claude Code uses `claude plugin disable ddgs-plugin@sinon`.

Follow the [package instructions](#current-plugins) for the new ID.
Start a new session and check that only one copy of the server is active.

## Migrate Lean and TLA+

A marketplace refresh lists the new IDs and leaves existing installations under their old IDs.

1. Refresh the [marketplace](#update-installed-plugins).
2. Remove the old ID with `codex plugin remove <old-id>` or `claude plugin uninstall <old-id>`.
   In Claude Code, use the original install scope if it differs from the user scope.
3. Install the new ID from its [package instructions](#current-plugins).

Replace `lean-plugin@sinon` with [`lean@sinon`](./plugins/lean/README.md#install).
Replace `tlaplus-plugin@sinon` with [`tlaplus@sinon`](./plugins/tlaplus/README.md#install).
Start a new session and check that each server appears once.

## Update Installed Plugins

Refresh the Claude Code catalog before updating an installed plugin:

```sh
claude plugin marketplace update sinon
claude plugin update workgraph@sinon
```

Replace `workgraph` with the installed plugin's name and select its installation scope with `--scope` when needed.
Run `/reload-plugins` in the active Claude Code session or open a new session to load the update.
Check the installed version and scope with `claude plugin list --json`.

For a Git marketplace registered in Codex, refresh the marketplace snapshot:

```sh
codex plugin marketplace upgrade sinon
codex plugin list --marketplace sinon --json
```

The Codex update behavior below is based on the main branch as of 2026-10-31.
Check the installed plugin's version and enabled state after the refresh.
A successful marketplace upgrade can leave an external plugin's cached copy unchanged when only its upstream source has advanced.
For an already-enabled plugin that remains stale, install it again from the refreshed catalog:

```sh
codex plugin add workgraph@sinon
codex plugin list --marketplace sinon --json
```

Replace `workgraph` with the installed plugin's name and confirm the resulting version and enabled state.
The `add` command enables the plugin, so keep previously disabled plugins disabled through the host's plugin controls.
For a local marketplace, update its checkout before refreshing the installed plugin through the host or this already-enabled-plugin path.

After refreshing an enabled plugin with hooks, open `/hooks` in a supported local Codex session and review its current trust status.
Changes to packaged skills, documentation, or manifest metadata can require renewed approval even when hook commands are unchanged.
If you intend to run those hooks, review the updated plugin and approve its hooks through the host controls when prompted.
Keep intentionally disabled hooks disabled and respect managed hook policy.
After trust is confirmed, start a fresh supported session and inspect the hook result to confirm execution.
Cloud orchestration does not run local plugin hooks, even when tools execute locally.
Use the plugin's documented manual workflow in that environment where available.

Omitting a Git revision selector lets the host follow the upstream default branch.
A branch selector such as `main` can also advance, so removing it does not diagnose every stale update.
Claude Code uses the plugin manifest's release version first, then the marketplace entry's version, and otherwise a source-derived version.
Publishers must increase a declared release version when the packaged content changes so a cached installation can detect the update.

## Maintaining The Catalogs

Run `pnpm check:catalog:report` to compare Claude Code and Codex listings without installing plugins or contacting upstream repositories.
To inspect another checkout, run `node .github/scripts/check-catalog.ts /path/to/checkout`.
The JSON report lists each plugin by name with its source, version, and local `SKILL.md` paths per host.
A `null` host means the catalog omits the plugin, as Codex does for `codex-app-server`.
External skills and undeclared versions are `null` because the report reads only repository files.
An empty skill list means the local package exposes no discovered skills.
Claude Code scans `skills/` alongside directories declared in the manifest and marketplace entry.
If both the `skills/` directory and the `skills` field are absent, Claude Code loads a root `SKILL.md` as a single skill.
If the entry sets `strict` to `false` and the plugin has a manifest, declaring skills in the entry causes a conflict.
Codex uses its native manifest first and replaces the default `skills/` directory with valid custom roots.
Use `./` to start a relative skill path.
Claude Code also accepts `.` and `./` for the plugin root.
For `.codex-plugin/plugin.json`, Codex searches up to six directory levels below each root and skips hidden directories.
The repository check rejects symbolic links and reports invalid paths even when the host would ignore them.
Missing references and conflicting declarations produce diagnostics on stderr and a nonzero exit status.

Edit both host catalogs to add, remove, or change a shared catalog entry.
Keep each local package's Codex identity aligned with its Claude marketplace entry.
Keep a local `.claude-plugin/plugin.json` manifest's identity fields aligned with its marketplace entry.
External `git-subdir` sources use matching URLs and subdirectories in both catalogs.
Omit Git revision selectors from external sources, including `ref` values such as `main` and `sha` commit pins.
Keep external release metadata in the upstream plugin manifest.
Use `yyyy.M.d-seq` for local releases, with no leading zeros in the month, day, or daily sequence.
Start each day's sequence at 1.
For example, the tenth release on January 9, 2026 is `2026.1.9-10`.
`pnpm check:plugin-versions` resolves local entries by directory and checks host coverage, plugin names, and release versions against the native manifests.
PR checks also require an existing local plugin to advance its release when tracked files in its package change.
To compare against a base commit locally, run `pnpm check:plugin-versions "$(git rev-parse origin/main)"`.
Validate the Claude catalog with `claude plugin validate .` after catalog edits.

## License

The repository root and plugins whose manifests declare `MIT` use the [MIT License](./LICENSE).

The following plugins use their local canonical Apache-2.0 license:

- [harness](./plugins/harness/LICENSE)
- [spec-driven-development](./plugins/spec-driven-development/LICENSE)
