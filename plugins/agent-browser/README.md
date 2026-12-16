# Agent Browser

Use [Agent Browser](https://github.com/vercel-labs/agent-browser#installation) to automate a browser.
Complete the browser setup before opening a page.
Use a separate browser profile for untrusted pages and confirm form submissions before sending data.

Put Bun 1.4 or later on the host's `PATH`.
The launcher uses an installed `agent-browser` first and downloads it with Bun if absent.
For system certificates, use Node.js 22.19+ on 22.x, 24.6+ on 24.x, or a newer supported major.

With Sinon registered, install the plugin in your host.

- Codex uses `codex plugin add agent-browser@sinon`.
- Claude Code uses `claude plugin install agent-browser@sinon`.
- In Cursor, select **Agent Browser MCP** from `ririnto/sinon`.

Start a new session and check that the browser tools appear before opening a page.
