---
metadata:
  reference:
    Agent Plugins:
      version: 1.1.0
      url: https://agent-plugins.org/specification
    Portable schemas:
      version: 1.0.0
      url:
        - https://agent-plugins.org/schemas/1.0.0/plugin.schema.json
        - https://agent-plugins.org/schemas/1.0.0/mcp.schema.json
    Agent Skills:
      url: https://agentskills.io/llms-full.txt
    OpenAI packaging:
      url: https://developers.openai.com/plugins/build/plugins.md
    Codex loader:
      tag: rust-v0.180.0
      url:
        - https://raw.githubusercontent.com/openai/codex/rust-v0.180.0/codex-rs/utils/plugins/src/plugin_namespace.rs
        - https://raw.githubusercontent.com/openai/codex/rust-v0.180.0/codex-rs/core-plugins/src/loader.rs
    Claude Code:
      url:
        - https://code.claude.com/docs/en/plugins/manifest-reference.md
        - https://code.claude.com/docs/en/plugins/loading.md
        - https://code.claude.com/docs/en/skills.md
---

# Plugin compatibility

Use Agent Plugins 1.0.0 for packages that Codex can load without losing behavior.
The published 1.1.0 specification adds portable `hooks.json`, but Codex CLI 0.180.0 rejects that manifest version before loading components.
The portable schema requires only `$schema` and `name`.
Sinon also needs `version` for updates and keeps the description, author and license with the package.
See [Java](../plugins/java/plugin.json) for a skills package and [DDGS](../plugins/ddgs/plugin.json) for a portable server.

## Shared files and host contracts

- Both hosts discover `skills/<name>/SKILL.md` with a matching name and a nonempty description.
  Agent Skills defines string metadata values, so source lists use literal YAML strings.
  Keep supporting files inside the package.
- Portable clients discover schema-qualified `mcp.json` without a manifest path field.
  The 1.0.0 stdio schema cannot express the [Lean](../plugins/lean/mcp.json) and [TLA+](../plugins/tlaplus/mcp.json) timeouts or Lean's environment forwarding list.
  Those packages keep native Codex manifests instead of losing launch settings.
- Portable stdio servers start in the installed package by default.
  CodeGraph keeps its native Codex manifest because its default search must start in the checkout.
  Agent Browser and Agent Desktop also retain native launch behavior to preserve the base for relative file arguments.
  We inspected their tool schemas but did not exercise browser or desktop actions.
- Claude Code documents `.claude-plugin/plugin.json` or marketplace metadata and `.mcp.json` for servers.
  Its launchers, agents and LSP files retain their host contracts.
  Successful installation through the Claude catalog does not establish support for reading Agent Plugins manifests.
- CodeGraph shares [hook commands](../plugins/codegraph/hooks/hooks.json) between Claude Code and Codex, not a portable hook format.
  Claude Code discovers this path by default.
  OpenAI documents default discovery and a compatibility overlay, but the tested CLI needed an explicit inline `extensions.com.openai.hooks` path with a portable manifest.
  The shipped native package uses default discovery in both hosts.
  Cursor has its own manifest and event names.

## Reproduce the host checks

The observations below apply to Codex CLI 0.180.0 and Claude Code 2.1.358 on macOS arm64 on 2027-01-01.
Run `pnpm check:catalog:report` and `pnpm check:markdownlint-cli2` first.
Compare the installed inventory with the local report, excluding external entries.
Validate portable manifests and MCP files against the matching schemas above with a JSON Schema 2020-12 validator.

Use a disposable shell and fresh directories for each variant.
Keep the required executables on `PATH` and omit credentials from the environment.
Run this setup from the repository root:

```sh
repo=$(pwd -P)
scratch=$(mktemp -d)
env -i PATH="$PATH" HOME="$scratch" CODEX_HOME="$scratch/codex" CLAUDE_CONFIG_DIR="$scratch/claude" repo="$repo" sh
```

In that shell, register the local marketplace and install one package at a time:

```sh
cd "$HOME"
mkdir -p "$CODEX_HOME" "$CLAUDE_CONFIG_DIR"
git init project
cd project
printf 'def sinon_test(): return 1\n' > sample.py
git add sample.py
codex plugin marketplace add "$repo"
claude plugin marketplace add "$repo"
name=codegraph
codex plugin add "$name@sinon"
claude plugin install "$name@sinon"
claude plugin details "$name"
```

Use `codex app-server` over stdio with the `initialize` handshake and experimental API enabled.
Generate the request schemas with `codex app-server generate-json-schema --experimental --out "$HOME/schema"`.
Pass the project path in `cwds` and use the absolute `.agents/plugins/marketplace.json` path for `plugin/read`.

| Check | Codex | Claude Code | Observed result |
| --- | --- | --- | --- |
| Install each local entry | `plugin/read` and `skills/list` with `forceReload` | `claude plugin details` | Both reported 16 packages and 54 skills. |
| Load Harness | `$harness:implement` | `/harness:implement` | Both sent the installed skill instructions to a loopback model endpoint. |
| Start servers after reviewing the fixture | `mcpServerStatus/list` | `claude mcp list` | Codex returned tools for all six servers and Claude reported six connections. |
| Review CodeGraph before trust | `hooks/list` | `claude plugin details codegraph` | Codex listed two startup handlers and a worktree matcher, and Claude listed both event types. |
| Start a fresh trusted local session | Review the two startup commands in `/hooks` first | Review the plugin and trust only the disposable checkout | Both built a CodeGraph index and `git check-ignore .codegraph/codegraph.db` succeeded. |

Keep the session open for asynchronous handlers and inspect the index with `codegraph status` and `codegraph query sinon_test`.
Call `codegraph_explore` through `mcpServer/tool/call` in a new Codex thread with only `query` set to `sinon_test`.
The native server returned the function in `sample.py`.
The portable server with working hooks searched the package cache instead and required an explicit `projectPath`.
A short failed turn can exit before startup finishes.
The loopback endpoint records the outgoing request without generating a model response.
These checks do not establish automatic skill selection, model compliance, worktree event execution, Cursor behavior or support in desktop and cloud sessions.

## Retest Codex precedence

Copy the marketplace and CodeGraph package to a temporary tree for each case.
Keep the catalog identity, version, server and hook commands fixed.
Start with the shipped native package.
For each portable variant, copy the native identity to root `plugin.json`, remove `mcpServers` and add the matching `$schema` to both `plugin.json` and `mcp.json` as in DDGS.
For the inline variant set `extensions.com.openai.hooks` to `./hooks/hooks.json`.
Give the native and portable manifests distinct descriptions and compare `plugin/read` with `hooks/list` after installation.

| Layout | Observed result |
| --- | --- |
| Native only | Codex discovered both startup handlers. |
| Root 1.0.0 without extensions | Codex read the server but reported no hooks. |
| Same root plus native manifest, with or without native `hooks` pointing to `./hooks/hooks.json` | The root description won and Codex reported no hooks. |
| Root 1.0.0 with the inline extension and no native manifest | Codex discovered both startup handlers and ran them after trust. |
| Root 1.1.0 plus native manifest | Installation failed instead of falling back. |
