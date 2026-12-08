---
metadata:
  reference:
    Go tool dependencies:
      url: https://go.dev/doc/modules/managing-dependencies#tools
    shfmt:
      version: 3.14.1
      url: https://raw.githubusercontent.com/mvdan/sh/v3.14.1/cmd/shfmt/shfmt.1.scd
---

# Shell Tool Reference

This document owns the `shell` profile commands and target integration rules for repositories with shell scripts.
It accompanies the [shell language rules](../languages/shell.md) and [shared rules](../rules.md).
Native configuration and manifest sources live under `tooling/shell/`.

## Scope And Detection

Select the `shell` profile for a repository root that tracks `*.sh` files.
Git supplies the file list for both tasks.
The profile's Husky hooks compose the commands below after the shared Markdown checks.
The profile introduces no shell test harness.

## Toolchain

The profile registers shfmt v3.14.1 and Task v3.54.0 as Go tools in the target's root `go.mod`.
Use Go 1.26.4 or later and meet any higher requirement in the root module.

## Install The Tools

If the target has no root `go.mod`, run `GOWORK=off go mod init <module-path>` from the repository root with a project-owned module path.
For a Go project, reuse its root module and keep its existing module path, requirements, and replacements.
Run the setup command from the repository root after the baseline supplies the package scripts:

```sh
pnpm shell:tools
```

The command adds both tools to the root module with `go get -tool`.
If the module already selects a compatible shfmt version, use that version in the `go get -tool` arguments.
Review the changes and commit `go.mod`, `go.sum`, and `Taskfile.yaml` together.
For an existing profile installation, update the shell package scripts, Taskfile, and selected CI job together.

## Native Configuration Sources

| Source file | Destination | Write rule |
| --- | --- | --- |
| `tooling/shell/.editorconfig` | `.editorconfig` | create when absent, otherwise merge only missing sections and keys during native integration |
| `tooling/shell/Taskfile.yaml` | `Taskfile.yaml` | create when absent, otherwise merge the shell tasks into the target's Taskfile during native integration |

The fresh-root configurator creates missing files and keeps existing files verbatim.
If the target owns a Taskfile, add the check and fix tasks before activating its hooks or CI job.
The shell section selects two-space indentation through EditorConfig.
Without parser or printer flags, shfmt reads these settings instead of using its default tab indentation.
When the target already owns an `.editorconfig`, keep its shell section and resolve conflicts in favor of the target.

## Validation Commands

Use the [project baseline](baseline.md) for the root pnpm manifest, catalog, Markdownlint configuration and real Husky hooks.
The hooks in `tooling/shell/.husky/` run the shared Markdown check before the shell format check on both commit and push.

Run at the repository root, over git-tracked scripts only:

```sh
pnpm check:shfmt
pnpm fix:shfmt
```

Both scripts run Task and shfmt from the root module with Go workspace mode disabled.
The fix rewrites tracked shell files in place.
Read the [shell path-handling rules](../languages/shell.md#files-and-paths) when adapting these pipelines.

## Dialect Selection

shfmt infers the dialect from the shebang line.
A `#!/usr/bin/env sh` shebang checks as POSIX `sh`.
A `bash` shebang checks as Bash and permits Bash-only syntax.
When a script's shebang and its syntax disagree, fix the shebang or the syntax at the root cause instead of adding per-file exemptions.

## CI Behavior

The GitHub catalog `ci/github/shell.yaml` selects Go from the root `go.mod`.
The GitLab catalog `ci/gitlab/shell.gitlab-ci.yaml` uses the `golang:1.27` image.
Both jobs run `GOWORK=off go tool task check:shfmt` from the repository root.
The GitLab job declares `stage: validate`.
Add that stage to the target's pipeline stages when it does not exist.
