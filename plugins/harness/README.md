---
description: >-
  Overview of the Harness plugin for shared implementation, review, and target-repository installation guidance.
metadata:
  reference:
    Claude Code plugins:
      url: https://code.claude.com/docs/en/plugins/manifest-reference.md
    OpenAI Codex plugins:
      url: https://developers.openai.com/plugins/build/plugins.md
---

# Harness

Harness provides three skills: `implement`, `review`, and `harness-install`.
The installer materializes the implementation and review skills and their canonical documentation in a target repository.
The skills route each task to shared rules and context-specific language and tool guidance.
The installed skills are project-local copies derived from the current canonical files.
The installer selects `.claude/skills/` for Claude Code and `.agents/skills/` for Codex.

## Skills

| Skill | Use |
| --- | --- |
| `implement` | Implement a feature, bugfix, refactor, or design change. |
| `review` | Review a diff or completed change for correctness, drift, and rule compliance. |
| `harness-install` | Install the implement and review skills and their current documentation into a target repository. |

The skills use the instruction files selected by the active host.

Claude Code loads this package through the Sinon marketplace entry and its default component paths.
Codex uses `.codex-plugin/plugin.json` to load skills from the default `skills/` directory.

## Package Inventory

- `.claude-plugin/icon.png` is the Harness plugin listing icon.
- `.codex-plugin/plugin.json`: Codex plugin manifest for the packaged skills.
- `skills/implement/SKILL.md`: implementation procedure.
- `skills/review/SKILL.md`: review procedure.
- `skills/harness-install/SKILL.md`: target-repository installation procedure.
- `docs/rules.md`: canonical implementation, design, frontend, and test-quality rules shared by both skills, plus the index of language and tool documents.
- `docs/languages/`: per-language rules for Java, Kotlin, TypeScript, JavaScript, Python, Go, Rust, and shell.
- `docs/tools/`: profile-specific detection, native configuration, merge, command, CI, and limitation guidance.
- `ci/`: optional GitHub Actions and GitLab CI catalogs for the seven supported profiles.
- `tooling/`: native configuration fragments, the standalone Kotlin ruleset module, and profile-local rule plugins.
- `tooling/{gradle,maven,pnpm,uv}/`: project-owned API documentation configuration for the selected public entry points.
- `tooling/gradle/package.json`: bounded pnpm manifest merge guidance for Markdown checks, Gradle aliases, and hook scripts.
- `tooling/pnpm/.husky/`: Node hooks that delegate to the target's pnpm script entrypoints.
- [Copy the Markdown rules](tooling/pnpm/docs/copy-markdown-rules.md) lists the source files, exclusions, and verification commands.
- `tooling/pnpm/rules/no-sensitive-content.ts`: canonical, opt-in sensitive-content Markdownlint diagnostics exposed through Sinon's private root package.
- `scripts/configure.ts`: conflict-aware fresh-root baseline materialization for verified eligible projects.
- `scripts/materialize-sample.ts`: copies a runnable workspace or module sample into an empty directory.
- `samples/`: independent Go, pnpm, Gradle, Maven, Cargo, and uv projects with native workspace or module configurations.
- `docs/tools/baseline.md`: standing eligibility, native profile selection, and installation proof.
- `docs/tools/frontend.md`: frontend and React design, lint, Radix, and Storybook integration.
- `docs/tools/lint-rule-mapping.md`: upstream rule decisions and consumer migration boundaries.
- `tooling/{gradle,maven,go,rust,uv,shell}/`: native tool scripts and hook configurations that check Markdown before native tools.
- `tooling/frontend/` and `tooling/react/`: bounded frontend manifests, catalogs, and Storybook renderer sources.

## Workspace Samples

Create an empty directory and copy a sample into it with Node.js 24:

```sh
node scripts/materialize-sample.ts --sample go-workspace --target <empty-directory>
```

Run `node scripts/materialize-sample.ts --help` from the Harness package for the available names.
Each copied project owns its configuration and documents its native build and test commands.
The [Gradle multi-module sample](samples/gradle-multi-module/README.md) is the baseline for the [Gradle consumer comparison](docs/tools/gradle-consumers.md).
The materializer rejects nonempty destinations and does not link the copied project to Sinon.

## Sensitive-Content Export

Markdownlint CLI2 consumers can load `sinon/rules/no-sensitive-content` from a Sinon Git dependency.
The [pnpm interface guide](docs/tools/pnpm.md#sensitive-content-export) documents installation, explicit build approval, configuration, and heuristic limits.
The native ESM rule requires no build or runtime dependency and provides diagnostics without fixes or sensitive values.
It preserves the `sensitive-content` identifier and `security` tag.
This export is opt-in and does not enable a repository-wide policy or establish complete secret detection.
The root package remains private, and its `0.0.0` version supports packaging rather than an npm registry release.

## Ownership And Safety

`docs/rules.md` is the common rule source.
Language documents own language-specific rules, and tool documents own profile-specific integration guidance.
A rule stated in a canonical document is not restated in a skill.
Change consumers only when their routing or contract changes.
Published consumers link to `../../docs/rules.md` from their skill directories.
The installer rewrites that link to `../docs/rules.md` in each target copy, keeping both layouts self-contained.
References from language and tool documents to common rules stay `../rules.md` in both layouts.
The installer reads current canonical inputs and writes only mapped target paths.
It manages only `implement` and `review` skills and their supporting documents, preserving other target skills.
Its preview separates safe creates and unchanged files from conflicts that require explicit replacement authority.
For Kotlin Gradle targets, it merges the rule sources, resources, and tests into target-owned `buildSrc/` as described in the [Gradle profile](docs/tools/gradle.md#kotlin-ruleset-integration).
The Harness Kotlin catalog pins Kotlin Gradle plugin `2.5.0`, which fully supports Gradle `8.14` through `9.8.1`.
Supported Maven targets retain the standalone Kotlin module.
The service descriptor makes the ruleset provider discoverable.
