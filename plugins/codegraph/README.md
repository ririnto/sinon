# CodeGraph

Use [CodeGraph](https://github.com/colbymchenry/codegraph) to find symbols and trace calls in a Git checkout.

Install Git, a POSIX shell and Bun 1.4 or later.
The plugin uses `codegraph` from the host's `PATH` when available.
For the Bun package fallback, install Node.js 22.19+ on 22.x, 24.6+ on 24.x, or a newer supported major for system certificates.

On Windows, add the Git for Windows `bin` directory to the host's `PATH` and restart the host.
Check `sh -c 'git --version'` and `sh -c 'bun --version'` in PowerShell.
For a host running in WSL, install the tools inside WSL.

With Sinon registered, install the plugin in your host.

- Codex uses `codex plugin add codegraph@sinon`.
- Claude Code uses `claude plugin install codegraph@sinon`.
- In Cursor, select **CodeGraph** from `ririnto/sinon`.

## Index a checkout

Review the [startup hooks](hooks/hooks.json) before approving them.
They add `.codegraph` to Git's local exclude file and initialize the index at the checkout root.
Linked worktrees share the exclude file.
If file watching is unavailable, CodeGraph can install Git sync hooks.
Claude Code also initializes a worktree when you enter it.

Start a session inside the checkout and ask for the callers of a known symbol.
Pass the worktree root as `projectPath` when querying a different worktree over an existing connection.
To check progress from the checkout, substitute the installed plugin directory in this command.

```sh
bun --config="/path/to/codegraph/bunfig.toml" "/path/to/codegraph/mcp.ts" status
```
