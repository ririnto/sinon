---
name: formal-verification
description: Check the Promtool runner's TLA+ models and Lean result proof when downloads, signaling, or cleanup order changes.
---

# Formal verification

Use this skill for changes to the [Promtool runner](../../../plugins/observability-assets/tests/promtool/run.ts).

- [Child lifecycle](references/child-lifecycle/README.md) checks signal forwarding and the result reported after the child closes.
- [Download lifecycle](references/download-lifecycle/README.md) checks that success waits for both assets and that failure waits for pending work to settle.

From the repository root, use the installed workspace dependencies.

```sh
pnpm check:formal-layout
pnpm check:models
pnpm check:proofs
pnpm check:statecharts
```

After TLC succeeds, `pnpm check:models` [replays the graph](scripts/replay.ts) against the runner.
Each external event gets one turn for the runner's promise reactions before the next input.
On a mismatch, use the reported event prefix to reproduce it.
Extra TLC arguments select a model-only run so callers can request a custom dump or partial exploration.
Read the counterexample trace and the transition names in the model when interpreting a TLC counterexample or updating a Mermaid projection.
`pnpm check:statecharts` checks the Mermaid and SVG files without writing them.
Run `pnpm fix:statecharts` to regenerate them from TLC transitions.
The models bound the modeled interleavings and do not replace the runner's process and archive tests.
The Lean proof checks first-signal retention and result precedence over arbitrary finite signal histories.
