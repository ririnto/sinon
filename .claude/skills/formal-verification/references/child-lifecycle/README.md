# Promtool child lifecycle

The model checks that the runner reports its result only after the child closes and its signal listeners are removed.
It also checks that the runner forwards signals in order, including a signal received before a child PID is known.

![Child lifecycle statechart](ChildLifecycle.svg)

- [TLA+ model](../../assets/child-lifecycle/ChildLifecycle.tla)
- [TLC configuration](../../assets/child-lifecycle/ChildLifecycle.cfg)
- [Mermaid source](ChildLifecycle.mmd)
- [Statechart view](../../scripts/child-lifecycle/view.ts)

Run `pnpm check:models ChildLifecycle` from the repository root.
The [replay](../../scripts/child-lifecycle/replay.ts) drives `execute` through 202 input schedules starting with and without a known PID.
It substitutes a child for the spawn call, invokes the runner's signal listeners, and checks forwarding attempts, cleanup and the result after each input.
It also checks that unrelated listeners for both signals stay registered.
The replay lets the close continuation finish before another input.
Only TLC considers intervening signals in that gap.
The [shared model notes](../../../../../plugins/observability-assets/tests/promtool/model/README.md#child-lifecycle) describe the one-child, two-signal bound and the mapping to runtime behavior.

## Lean result contract

[ChildResult.lean](../../assets/child-lifecycle/ChildResult.lean) proves the pure result decision inside `execute`.

| Production operation | Lean guarantee |
| --- | --- |
| Retain the first received signal with `interruptedBy ??= signal`. | `remembersHead` preserves the first event across any finite input list. |
| Throw the captured spawn error before reporting an exit code. | `spawnFailureWins` takes precedence over every signal history and close code. |
| Report 130 or 143 for the first signal. | `firstInterruptWins` and `firstTerminateWins` preserve that decision. |
| Return a child code or reject an unexpected signal. | `unmodifiedExitCode` and `missingExitCodeFails` cover histories without signals. |

Run `pnpm check:proofs`.
The actual two-signal replay checks these decisions through `execute`.
Lean does not prove the operating-system event ordering or the identity of the error object.

Use disposable copies to make the model retain the last signal, ignore a spawn error, or return success for an absent code.
Each change must fail its theorem.
The corresponding mutations of `execute` must also fail the child lifecycle replay.
Restore both files and rerun the checks.
