# Repository Guidelines

Use the [check guide](docs/checks.md) to choose checks for the affected consumer.
There is no root build step: the hosts load plugin packages directly.

For plugin work, follow the [package guidance](plugins/AGENTS.md) and keep changes and consumer tests in the owning package.
Put Markdownlint extensions and their standalone tests in `rules/` and Oxlint JavaScript plugins beside the owning configuration in its `plugins/` directory.
Keep one rule per locally maintained lint module and put shared parsing in separate modules.
Keep root tooling with its caller instead of adding a root `scripts/`.
Follow the [Agent Skills layout](https://agentskills.io/llms.txt) for repository skills under `.claude/skills/`.
Name read-only validation scripts `check:<scope>` and source-writing counterparts `fix:<scope>`.

- **Source and documentation:** Read [repository conventions](docs/agent-references/repository-conventions.md) and, for TypeScript, [TypeScript conventions](docs/agent-references/typescript.md).
- **Skills, hooks, prompts, and agent roles:** Read [instruction authoring](docs/agent-references/instruction-authoring.md) before choosing the instruction's owner or loading point.
- **Publication:** Read [contribution guidance](CONTRIBUTING.md) before committing, opening a pull request, or integrating.

Write repository guidance and agent handoffs in English.
Place an enforceable policy in the owning tool or check rather than repeating it in instructions.
Keep focused checks read-only and use temporary directories for fixtures.
Test observable behavior through actual consumers, commands, or rendered interfaces.
Remove tests that merely compare fixed source or configuration strings or restate declared inputs.
Document workflows, reasons, and non-obvious contracts instead of duplicating values discoverable in code, configuration, or CLI help.
Keep code self-explanatory and omit redundant comments.
Preserve mandatory notices, non-obvious safety constraints, and actual security or output contracts.
Migrate callers with their replacement and retain compatibility only for an external contract.

Carry authorized work to the consumer entry point and report observed evidence and limitations.
Proceed on reversible assumptions and surface decisions that need new authority without blocking independent work.
Only the user-facing session owns integration and publication unless it explicitly delegates Git authority.
Review outgoing changes for secrets and private details.
Keep committed rationale and evidence portable and free of work-item identifiers and review URLs.
Use branch names for tracking and handoffs.
