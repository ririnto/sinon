# Repository Guidelines

## Setup and checks

Use the Node.js range and pnpm pin in [`package.json`](package.json).
See [verification prerequisites](docs/verification.md) for Java, Go, and network access.

```sh
pnpm install --frozen-lockfile
pnpm check:ultracite
pnpm check:markdownlint-cli2
pnpm check:typescript
pnpm check:test:unit
pnpm check
```

There is no root build step: the hosts load plugin packages directly.
Pass a test path to `pnpm check:test:unit`, for example `pnpm check:test:unit rules`.

## Where to work

- [`plugins/`](plugins/AGENTS.md) contains independently installable packages; keep a change and its consumer tests within the owning package.
- [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) and [`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json) are separate host catalogs.
- [`rules/`](rules/) contains repository lint rules; [`.github/scripts/`](.github/scripts/) contains repository checks and staged-path dispatch.

## Conventions

Place Markdownlint extensions and their standalone tests in `rules/`, and Oxlint JavaScript plugins in the `plugins/` directory of the owning configuration.
Keep one rule per locally maintained lint module and put shared parsing helpers in separate modules.
Keep root tooling with its caller instead of adding a root `scripts/`; follow the [Agent Skills layout](https://agentskills.io/llms.txt) for repository skills under `.claude/skills/`.
Name read-only validation scripts `check:<scope>` and source-writing counterparts `fix:<scope>`.

- **Source and documentation:** Read [repository conventions](docs/agent-references/repository-conventions.md) and, for TypeScript, [TypeScript conventions](docs/agent-references/typescript.md).
- **Skills, hooks, prompts, and agent roles:** Read [instruction authoring](docs/agent-references/instruction-authoring.md) before choosing the instruction's owner or loading point.
- **Publication:** Read [contribution guidance](CONTRIBUTING.md) before committing, opening a pull request, or integrating.

Write repository guidance and agent handoffs in English.
Place an enforceable policy in the owning tool or check rather than repeating it in instructions.
Keep focused checks read-only and use temporary directories for fixtures.
Migrate callers with their replacement and retain compatibility only for an external contract.

Carry authorized work to the consumer entry point and report observed evidence and limitations.
Proceed on reversible assumptions and surface decisions that need new authority without blocking independent work.
Only the user-facing session owns integration and publication unless it explicitly delegates Git authority.
Review outgoing changes for secrets and private details.
Keep committed rationale and evidence portable and free of work-item identifiers and review URLs.
Use branch names for tracking and handoffs.
