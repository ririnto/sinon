# Lean MCP

Install the plugin in Codex:

```sh
codex plugin add lean-plugin@sinon
```

Install the plugin in Claude Code:

```sh
claude plugin install lean-plugin@sinon
```

Use Node.js 24.6 or later with `npx` on the host's `PATH`.
The `lean` server runs `npx --yes --ignore-scripts @lean-plugin/mcp@lean-4.38.0` over stdio.
The first launch needs npm registry access to download the server and its runtime.
Both hosts allow 420 seconds per tool call.
Codex allows 60 seconds for startup.
For the same startup limit in Claude Code, run `MCP_TIMEOUT=60000 claude`.
This [Claude Code setting](https://code.claude.com/docs/en/mcp) applies to every MCP server in that session.

Use a dedicated, approved Lake project with `lake-manifest.json` and `lakefile.toml` or `lakefile.lean`.
Keep tokens, environment files, sockets, and unrelated source outside the project.
Start Claude Code in the approved project root.
The plugin pins Lean to [Claude Code's project directory](https://code.claude.com/docs/en/plugins-reference) through `${CLAUDE_PROJECT_DIR}`.

Codex uses the server's working directory by default.
To pin one project, run `LEAN_PLUGIN_PROJECT="$(pwd -P)" codex` from its root.
For a desktop host, set the same absolute path in the environment that starts Codex.
Restart the host after changing that environment.

Codex also forwards `LEAN_SYSROOT` for an optional local toolchain.
Leave `LEAN_PLUGIN_ALLOW_PROJECT_SELECTION` unset unless the host enforces approval for each project and tool.
Setting it to `1` lets callers select another project when no project is pinned.
Lake can execute code from the selected project.
See the [upstream setup guide](https://github.com/ririnto/lean-plugin#readme) for workspace and runtime requirements.
