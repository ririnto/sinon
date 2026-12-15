---
metadata:
  reference:
    Go tool dependencies:
      url: https://go.dev/doc/modules/managing-dependencies#tools
    shfmt:
      version: 3.15.0
      url: https://raw.githubusercontent.com/mvdan/sh/v3.15.0/cmd/shfmt/shfmt.1.scd
---

# Shell Tool Reference

This document owns the `shell` profile commands and target integration rules for repositories with shell scripts.
It accompanies the [shell language rules](../languages/shell.md) and [shared rules](../rules.md).
Native configuration and manifest sources live under `tooling/shell/`.

## Scope And Detection

Select the `shell` profile for a repository root that tracks `*.sh` files.
The check and fix tasks use Git's tracked file list.
They exclude `vendor`, `third_party` and `generated` directories at any depth and files with the `linguist-generated` or `linguist-vendored` Git attribute set.
Mark other generated or third-party scripts in the target's `.gitattributes` before enabling the tasks.
Extensionless wrappers, untracked files and inline workflow steps fall outside this selection.
Review authored workflow steps against the [command output rules](../languages/shell.md#command-output).

## Toolchain

The profile registers shfmt v3.15.0 and Task v3.54.0 as Go tools in the target's root `go.mod`.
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
The output checker imports the parser from shfmt's Go module.
It needs no global installation.
For an existing installation, copy the checker, merge the Taskfile changes and verify the package scripts, hooks and selected CI job together.

## Native Configuration Sources

| Source file | Destination | Write rule |
| --- | --- | --- |
| `tooling/shell/.editorconfig` | `.editorconfig` | create when absent, otherwise merge only missing sections and keys during native integration |
| `tooling/shell/Taskfile.yaml` | `Taskfile.yaml` | create when absent, otherwise merge the shell tasks into the target's Taskfile during native integration |
| `tooling/shell/check-output.go` | `.config/harness/check-shell-output.go` | install with the shell tasks |

The configurator preserves existing Taskfiles and EditorConfig settings.
It rejects a conflicting checker file before writing.
Commit the checker with the Taskfile so CI can run it from a fresh checkout.
If the target owns a Taskfile, add the check and fix tasks before activating its hooks or CI job.
The shell section selects two-space indentation through EditorConfig.
Without parser or printer flags, shfmt reads these settings instead of using its default tab indentation.
When the target already owns an `.editorconfig`, keep its shell section and resolve conflicts in favor of the target.

## Validation Commands

Use the [project baseline](baseline.md) for the root pnpm manifest, catalog, Markdownlint configuration and real Husky hooks.

Run at the repository root, over git-tracked scripts only:

```sh
pnpm check:shfmt
pnpm fix:shfmt
```

Both scripts run Task from the root module with Go workspace mode disabled.
The check runs the output diagnostic and then checks formatting.
Run `GOWORK=off go tool task check:shell-output` to isolate the diagnostic.
The fix only formats selected scripts.
It leaves output destinations for the author to choose.
Read the [shell path-handling rules](../languages/shell.md#files-and-paths) when adapting these pipelines.

## Output Diagnostics

The checker parses scripts without running them.
It reports literal `/dev/null` destinations on output redirections, including appends, stderr and combined streams.
It also checks direct `curl` calls, including executable paths, for `-o`, `--output`, `-D`, `--dump-header`, `--stderr` and `--out-null`.
It recognizes quoted literal fragments, attached short values, grouped flags and long options with `=`.
The option handling follows [curl 8.16](https://github.com/curl/curl/blob/curl-8_16_0/src/tool_getparam.c), including the end of options after `--`.
Input redirects, descriptor merges, quoted examples and arguments to data options remain valid.

Review computed destinations, indirect commands, curl config files and options outside the supported set separately.
No shell commands or variable expansions run to resolve those cases.

## Dialect Selection

The checker uses the shebang and defaults to Bash when it cannot identify the interpreter.
shfmt also reads EditorConfig dialect overrides.
Keep overrides consistent with the script's interpreter.
A `#!/usr/bin/env sh` shebang checks as POSIX `sh`.
A `bash` shebang checks as Bash and permits Bash-only syntax.
When a script's shebang and its syntax disagree, fix the shebang or the syntax at the root cause instead of adding per-file exemptions.

## CI Behavior

The GitHub catalog `ci/github/shell.yaml` selects Go from the root `go.mod`.
The GitLab catalog `ci/gitlab/shell.gitlab-ci.yaml` uses the `golang:1.27` image.
Both jobs run `GOWORK=off go tool task check:shfmt` from the repository root.
The GitLab job declares `stage: validate`.
Add that stage to the target's pipeline stages when it does not exist.
