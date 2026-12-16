# DDGS

Use [DDGS](https://github.com/deedy5/ddgs) to search the web with `search_text` or read a URL with `extract_content`.
Keep private terms and URLs out of requests to external services.

With Sinon registered, install the plugin in your host.

- Codex uses `codex plugin add ddgs@sinon` and requires POSIX `sh`.
- Claude Code uses `claude plugin install ddgs@sinon` and requires Python 3.10 or later.
- In Cursor, select **DDGS MCP** from `ririnto/sinon` and use Python 3.10 or later.

The host runs `ddgs mcp` when it finds `ddgs` on its `PATH`.
If that command fails, check that the installed package includes the `mcp` extra.
The launcher only falls back to uv when the executable is absent.

For the fallback, install uv 0.11 or later with `uvx` available to Codex or `uv` available to Claude Code and Cursor.
The first launch downloads dependencies using system certificates.
Start a new session after changing the host's `PATH`.
