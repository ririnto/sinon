# Agent Desktop

Use [Agent Desktop](https://github.com/vercel-labs/agent-desktop) to inspect and control applications through native accessibility APIs.
Confirm the target window before allowing input or a screenshot.

Put Bun 1.4 or later on the host's `PATH`.
The launcher uses an installed `agent-desktop` first and downloads it with Bun if absent.
For system certificates, use Node.js 22.19+ on 22.x, 24.6+ on 24.x, or a newer supported major.

With Sinon registered, install the plugin in your host.

- Codex uses `codex plugin add agent-desktop@sinon`.
- Claude Code uses `claude plugin install agent-desktop@sinon`.
- In Cursor, select **Agent Desktop MCP** from `ririnto/sinon`.

Start a new session and use `desktop_status` to check adapter health.
Check `desktop_permissions` before granting any additional OS access.
