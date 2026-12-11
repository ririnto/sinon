# State Machine Inventory

This reference inventories maintained first-party executable entrypoints and instruction workflows by their stateful behavior.
External reference examples and test scaffolding are not separate application state machines.
The linked tests cover selected behavior, not every possible filesystem race, process interleaving, or agent action.

## Runtime lifecycles

- The [baseline installer](../plugins/harness/scripts/configure.ts) checks eligibility, prepares files, previews conflicts, and creates missing files.
  After a write fails, the installer waits for outstanding writes and attempts to remove only files it successfully created that still have the expected contents.
  Cleanup is best effort, not a transaction against concurrent filesystem changes.
  The [baseline property test](../plugins/harness/tests/baseline-state-properties.test.ts) checks that rejected conflicts leave the target untouched.
- The [sample materializer](../plugins/harness/scripts/materialize-sample.ts) validates an empty regular target and source entries before copying the selected sample.
  Copy or filesystem failures can leave a partially populated target.
  Its [tests](../plugins/harness/tests/) cover the maintained sample and installer behavior.
- The [specification validator](../plugins/spec-driven-development/skills/spec-driven-development/scripts/sdd/commands/validate.ts) discovers documents, validates them, and aggregates results for each invocation.
  Unexpected filesystem errors can abort validation before the summary.
  The [validation property test](../plugins/spec-driven-development/tests/validation-state-properties.test.ts) checks aggregate counts and exit status across all valid and invalid combinations of the three document kinds.
- The [Promtool runner](../plugins/observability-assets/tests/promtool/run.ts) downloads the release archive and checksum index concurrently, aborts and settles both on failure, verifies the archive, and runs the selected executable.
  It forwards interruption signals to the child and removes its temporary directory in a `finally` block after installation or execution.
  The [Promtool reference](../plugins/observability-assets/tests/promtool/README.md) describes supported hosts, commands, and integrity checks, and the [release tests](../plugins/observability-assets/tests/promtool/release.test.ts) cover selected failure and child-process cases.
- The [Java wrapper](../plugins/java/scripts/jdtls-wrapper.sh) optionally selects an override or project Lombok jar, adjusts Java options when a usable jar is selected, and launches JDTLS.
  The [Lombok detector](../plugins/java/scripts/has-lombok.sh) resolves project candidates, and the [script tests](../plugins/java/tests/scripts.test.ts) cover selection and launch behavior.

## One-shot flows

- The [version snapshot command](../.github/scripts/sync-versions.ts) computes snapshots from root configuration, reports differences in check mode, or writes changed files in write mode.
  Concurrent writes are not a transaction, so a write failure can leave partial updates.
  The [version tests](../.github/scripts/sync-versions.test.ts) cover the command.
- Lint rules and parsers evaluate their inputs for an invocation and do not maintain an application lifecycle across invocations.

## Instruction workflows

- The [specification workflow](../plugins/spec-driven-development/skills/spec-driven-development/references/workflow.md) defines approval, review, implementation, and revision stages for people and agents.
  The [SPEC schema](../plugins/spec-driven-development/skills/spec-driven-development/assets/schemas/spec-frontmatter.schema.json) validates status membership, not whether a transition or approval occurred.

## Verification boundaries

The existing state references and linked tests describe their own scope.
The [Promtool lifecycle models](../.claude/skills/formal-verification/SKILL.md) check bounded download and child-process interleavings alongside the runtime tests.
A model describes its stated assumptions and transitions, and does not establish that arbitrary agent behavior follows an instruction workflow.
