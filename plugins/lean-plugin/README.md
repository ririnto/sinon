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

Use a dedicated, approved Lake project with `lake-manifest.json` and `lakefile.toml` or `lakefile.lean`.
Keep tokens, environment files, sockets, and unrelated source outside the project.
Start the host in the project root.
If the host cannot set the server working directory, configure `LEAN_PLUGIN_PROJECT` as the absolute project path in the host's server environment.
See the [upstream setup guide](https://github.com/ririnto/lean-plugin#readme) for workspace and runtime requirements.
