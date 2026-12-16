# TLA+ MCP

Install the plugin in Codex:

```sh
codex plugin add tlaplus-plugin@sinon
```

Install the plugin in Claude Code:

```sh
claude plugin install tlaplus-plugin@sinon
```

Use Node.js 24.6 or later with `npx` on the host's `PATH`.
The `tlaplus` server runs `npx --yes --ignore-scripts @tlaplus-plugin/mcp@tlaplus-1.8.0` over stdio.
The first launch needs npm registry access to download the server and its runtime.
If you installed the previous Git version, [refresh the marketplace](https://github.com/ririnto/sinon#update-installed-plugins) and update `tlaplus-plugin@sinon`.
See the [TLA+ MCP documentation](https://github.com/ririnto/tlaplus-plugin#readme) for server usage.
