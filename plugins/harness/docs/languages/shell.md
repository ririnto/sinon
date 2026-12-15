---
metadata:
  reference:
    POSIX shell language:
      version: "2024"
      url: https://pubs.opengroup.org/onlinepubs/9799919799/utilities/V3_chap02.html
---

# Shell Language Rules

This document owns POSIX-shell-specific rules for the `shell` profile.
The [shared rules](../rules.md) apply alongside these shell-only invariants.
The [shell tool reference](../tools/shell.md) owns commands and configuration.

## Dialect And Portability

Default to POSIX `sh` in scripts and workflow steps.
Use a `#!/usr/bin/env sh` shebang for portable scripts.
Use Bash features (`[[ ]]`, arrays, `local -n`, parameter expansion extras) only in scripts whose shebang declares `bash`, and only where POSIX cannot express the need.
Keep the dialect consistent inside one script.
Do not mix shebangs and syntax.

## Quoting And Expansion

Quote every expansion: `"$var"` and `"${var}"`, never bare `$var`.
Use `"$@"` for argument forwarding.
Prefer `${var:-default}` over separate existence checks.
Avoid `eval` outside a proven, quoted, single-purpose need, and never on data from an untrusted source.

## Errors And Control Flow

Start every script with `set -e`.
Check the exit status of commands whose failure changes the outcome.
Do not append `|| true` to hide failures.
Use `if command; then` over testing `$?` after the fact.
Brace syntax is POSIX `if/then/fi`, not JS-style braces.
Keep the native form.

## Files And Paths

Use `mktemp -d` for temporary directories and clean them with a trap.
Pass file lists null-delimited (`-z`, `-0`) whenever names cross a pipeline.
Use `--` option terminators when commands receive paths that begin with `-`.
Never parse `ls` output.

## Safety Boundaries

Treat every command that writes, removes, publishes, or reaches the network as a boundary crossing.
State its effect and target before running it.
Environment differences between macOS and Linux count as behavior changes.
Prefer the portable form when both exist.

## Command Output

Keep useful output and failure diagnostics visible or capture them in a private log.
Do not send stdout or stderr to `/dev/null`, including through curl output options.
Use a status-only mode when the result is the exit status and the tool still reports errors.
Reading from `/dev/null` supplies empty input.
Merging descriptors with `2>&1` preserves both streams when stdout remains available.

For a size check, save the response in a private directory and report its byte count.
A failed transfer exits with curl's status before the size check runs.
The exit trap removes the temporary data on either path.

```sh
#!/usr/bin/env sh
set -e
umask 077
work=$(mktemp -d)
trap 'rm -f "$work/body"; rmdir "$work"' 0
curl -fsS --output "$work/body" -- "$1"
wc -c <"$work/body"
```
