# Package Guidance

Follow the package-specific guidance for [Harness](harness/AGENTS.md) or [Spring](spring/AGENTS.md) when working in that package.

Validate a package in its installed layout without relying on repository-only files or another installed plugin.
Keep general orchestration profiles outside published packages.
Use [catalog maintenance](../README.md#maintaining-the-catalogs) for changes to either host catalog or plugin identity.
Keep release pins for external plugins with their upstream maintainers.

Use the [portable package layout](../docs/plugin-compatibility.md) unless the runtime needs a native contract.
Keep Claude Code servers in `.mcp.json` and portable servers in `mcp.json` at the plugin root.
Declare each MCP transport explicitly using the matching host schema.
Keep check commands with the package that owns their inputs and dependencies.
Use the [consumer checks](../docs/checks.md#exercise-the-consumer) after changing packaged content.
