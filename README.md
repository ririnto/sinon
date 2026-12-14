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
- `.claude-plugin/plugin.json`: native Claude plugin manifest with inline MCP servers.
- `.claude-plugin/marketplace.json`: Claude plugin entries and metadata.

Codex discovers shared skills from `skills/` and loads MCP files declared by its manifest.
Root `plugin.json` files are excluded because recognized Agent Plugin manifests shadow native manifests and skip hooks in the Codex main branch as of 2026-10-31.
Claude Code reads inline MCP servers declared by `.claude-plugin/plugin.json`.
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

- [document-creator](./plugins/document-creator/README.md)
- [harness](./plugins/harness/README.md)
- [java](./plugins/java/README.md)
- [jvm](./plugins/jvm/README.md)
- [kotlin](./plugins/kotlin/README.md)
- [netty](./plugins/netty/README.md)
- [observability-assets](./plugins/observability-assets/README.md)
- [reactor](./plugins/reactor/README.md)
- [spec-driven-development](./plugins/spec-driven-development/README.md)
- [spring](./plugins/spring/README.md)

## External Plugins

Sinon selects external plugins through its marketplace catalog.

- [agent-browser](https://github.com/ririnto/agent-browser-plugin): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the browser automation MCP tools and their version.
  Install it as `agent-browser-plugin@sinon` in either host.
- [agent-desktop](https://github.com/ririnto/agent-desktop-plugin): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the desktop automation MCP tools and their version.
  Install it with `claude plugin install agent-desktop-plugin@sinon`.
- [clear-writing](https://github.com/ririnto/clear-writing): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the writing skill and version.
  Install it as `clear-writing@sinon` in either host.
- [codegraph](https://github.com/ririnto/codegraph-plugin): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the CodeGraph integration, hooks, tests, and version.
  Install it with `claude plugin install codegraph-plugin@sinon`.
- [codex-app-server](https://github.com/ririnto/codex-app-server) is available only in the Claude Code catalog.
  The upstream repository owns the MCP runtime, thread-control skill, monitor, checks, and release version.
  Install it with `claude plugin install codex-app-server@sinon`.
- [ddgs](https://github.com/ririnto/ddgs-plugin): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the DDGS web search and content extraction MCP tools and their version.
  Install it with `claude plugin install ddgs-plugin@sinon`.
- [stop-slop](https://github.com/hardikpandya/stop-slop): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the prose skill, its MIT license, and its version.
  Install it as `stop-slop@sinon` in either host.
- [tlaplus-plugin](https://github.com/ririnto/tlaplus-plugin): the Sinon catalog follows the upstream default branch.
  Install it as `tlaplus-plugin@sinon` in either host to use the upstream TLA+ MCP server.
  To use the modeling skills, follow the [upstream checkout instructions](https://github.com/ririnto/tlaplus-plugin#install-the-editor-plugin-from-a-checkout).
- [workgraph](https://github.com/ririnto/workgraph): the Sinon catalog follows the upstream default branch.
  The upstream repository owns the runtime, Skills, and version.

## Registering This Marketplace in Claude Code

Claude Code supports registering marketplaces from GitHub repositories, generic git URLs, direct URLs to `marketplace.json`, and local paths.

For this repository, use a Git URL or local path.
Sinon uses relative sources such as `./plugins/java` inside `.claude-plugin/marketplace.json`, which require the plugin files from a checkout.
A direct HTTP URL fetches only the catalog and cannot resolve these relative plugin sources.

The Claude marketplace catalog for this repository is:

- `.claude-plugin/marketplace.json`

### Interactive registration

Register this marketplace from a local checkout:

```sh
claude plugin marketplace add /path/to/sinon
```

Register this marketplace from its HTTPS Git URL:

```sh
claude plugin marketplace add https://github.com/ririnto/sinon.git
```

After Claude Code registers the `sinon` marketplace, install a plugin from it with:

```sh
claude plugin install <plugin>@sinon
```

Examples:

```sh
claude plugin install document-creator@sinon
claude plugin install harness@sinon
claude plugin install workgraph@sinon
claude plugin install java@sinon
claude plugin install jvm@sinon
claude plugin install kotlin@sinon
claude plugin install netty@sinon
claude plugin install observability-assets@sinon
claude plugin install reactor@sinon
claude plugin install spec-driven-development@sinon
claude plugin install spring@sinon
```

### `~/.claude/settings.json`

You can also preconfigure the marketplace in `~/.claude/settings.json`:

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
  }
}
```

To enable a plugin by default, add it to `enabledPlugins`:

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

For a local checkout, use a directory source instead:

```json
{
  "$schema": "https://json.schemastore.org/claude-code-settings.json",
  "extraKnownMarketplaces": {
    "sinon": {
      "source": {
        "source": "directory",
        "path": "/path/to/sinon"
      }
    }
  }
}
```

If you are working from a local checkout instead of a registered marketplace, you can also load a plugin directly from its plugin root:

```sh
claude --plugin-dir /path/to/sinon/plugins/java
```

## Registering This Marketplace in Codex

Add the repository marketplace and install a plugin with the supported Codex CLI:

```sh
codex plugin marketplace add https://github.com/ririnto/sinon.git
codex plugin list --available --marketplace sinon
codex plugin add java@sinon
```

For a local checkout, use `codex plugin marketplace add /path/to/sinon`.
The Codex catalog at `.agents/plugins/marketplace.json` includes eligible local packages with a native Codex manifest, external sources, and Codex-only packages.
Herdr installs directly from its upstream GitHub repository in both hosts.
Its local source paths are relative to the repository root.
External Workgraph follows its upstream default branch.

Install plugins through the Codex plugin browser when using the desktop app.
Start a new session after installation and trust hooks when the host requests it.
CodeGraph provides separate Codex startup hooks and Claude startup and `EnterWorktree` hooks.
DDGS and CodeGraph prepare their upstream tools on demand with native package caches.
See each package README for runtime requirements and host-specific capabilities.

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
