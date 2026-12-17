# Lean MCP

## Install

Register Sinon in [Codex](https://github.com/ririnto/sinon#registering-this-marketplace-in-codex) or [Claude Code](https://github.com/ririnto/sinon#registering-this-marketplace-in-claude-code), then run the command for your host.

### Codex

```sh
codex plugin add lean@sinon
```

### Claude Code

```sh
claude plugin install lean@sinon
```

If you installed the former Sinon ID, follow the [migration steps](https://github.com/ririnto/sinon#migrate-lean-and-tla).

## Choose an approved project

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

## Troubleshoot startup

If `lean` fails to start, check that the host can find Node.js 24.6 or later and `npx` and reach the npm registry for the first download.
Check the launch command and timeouts in the [Codex launch configuration](mcp.json) or [Claude Code launch configuration](.mcp.json).
If the download exceeds Claude Code's startup limit, try `MCP_TIMEOUT=60000 claude`.
This [startup setting](https://code.claude.com/docs/en/mcp) affects all MCP servers in that session.
