# Package Guidance

Follow the package-specific guidance for [Harness](harness/AGENTS.md) or [Spring](spring/AGENTS.md) when working in that package.

Validate a package in its installed layout without relying on repository-only files or another installed plugin.
Keep general orchestration profiles outside published packages.
Use [catalog maintenance](../README.md#maintaining-the-catalogs) for changes to either host catalog or plugin identity.
Keep release pins for external plugins with their upstream maintainers.

Use native manifest fields for nondefault runtime locations and keep default locations undeclared.
Declare Claude MCP servers inline and Codex MCP servers in `.codex-plugin/mcp.json` or use its native `mcpServers` field for a custom location.
Declare each MCP transport explicitly using the matching host schema.
Keep check commands with the package that owns their inputs and dependencies.
Use the [consumer checks](../docs/verification.md#exercise-the-consumer) after changing packaged content.
