# Package Guidance

Follow the package-specific guidance for [Harness](harness/AGENTS.md) or [Spring](spring/AGENTS.md) when working in that package.

Validate a package in its installed layout without relying on repository-only files or another installed plugin.
Keep general orchestration profiles outside published packages.
Use [catalog maintenance](../README.md#maintaining-the-catalogs) for changes to either host catalog or plugin identity.
Keep release pins for external plugins with their upstream maintainers.

Use native manifest fields for nondefault runtime locations and keep default locations undeclared.
For MCP plugins, put Claude Code servers in `.mcp.json` at the plugin root and point the Codex manifest's `mcpServers` field to `./mcp.json`.
Declare each MCP transport explicitly using the matching host schema.
Keep check commands with the package that owns their inputs and dependencies.
Use the [consumer checks](../docs/verification.md#exercise-the-consumer) after changing packaged content.
