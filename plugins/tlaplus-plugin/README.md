# TLA+ MCP

## Install

Register Sinon in [Codex](https://github.com/ririnto/sinon#registering-this-marketplace-in-codex) or [Claude Code](https://github.com/ririnto/sinon#registering-this-marketplace-in-claude-code), then run the command for your host.

### Codex

```sh
codex plugin add tlaplus-plugin@sinon
```

### Claude Code

```sh
claude plugin install tlaplus-plugin@sinon
```

## Update or troubleshoot

If you installed the previous Git version, [refresh the marketplace](https://github.com/ririnto/sinon#update-installed-plugins) and update `tlaplus-plugin@sinon`.
If `tlaplus` fails to start, check that the host can find Node.js 24.6 or later and `npx` and reach the npm registry for the first download.
Check the package tag and timeouts in the [Codex launch configuration](.codex-plugin/mcp.json) or [Claude Code manifest](.claude-plugin/plugin.json).
If the download exceeds Claude Code's startup limit, try `MCP_TIMEOUT=60000 claude`.
This [startup setting](https://code.claude.com/docs/en/mcp) affects all MCP servers in that session.
See the [TLA+ MCP documentation](https://github.com/ririnto/tlaplus-plugin#readme) for server usage.
