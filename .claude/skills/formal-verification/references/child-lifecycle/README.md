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
