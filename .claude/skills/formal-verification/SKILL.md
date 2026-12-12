---
name: formal-verification
description: Check the Promtool runner's bounded TLA+ models when asset downloads, child-process signaling, or cleanup order changes.
---

# Formal verification

Use this skill for changes to the [Promtool runner](../../../plugins/observability-assets/tests/promtool/run.ts).

- [Child lifecycle](references/child-lifecycle/README.md) checks signal forwarding and the result reported after the child closes.
- [Download lifecycle](references/download-lifecycle/README.md) checks that success waits for both assets and that failure waits for pending work to settle.

From the repository root, use the installed workspace dependencies and Java.

```sh
pnpm check:formal-layout
pnpm check:promtool
pnpm check:statecharts
```

Read the counterexample trace and the transition names in the model when interpreting a TLC counterexample or updating a Mermaid projection.
`pnpm check:statecharts` leaves both SVGs untouched and fails if either is stale.
After changing either Mermaid source, run `pnpm fix:statecharts` to regenerate both SVGs, then rerun the check.
The models bound the modeled interleavings and do not replace the runner's process and archive tests.
