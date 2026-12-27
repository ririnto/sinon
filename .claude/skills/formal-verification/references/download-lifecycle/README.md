# Promtool download lifecycle

The model checks that success waits for both downloads.
On failure, the runner must signal cancellation, wait for both requests to settle, and report the original rejection.

![Download lifecycle statechart](DownloadLifecycle.svg)

- [TLA+ model](../../assets/download-lifecycle/DownloadLifecycle.tla)
- [TLC configuration](../../assets/download-lifecycle/DownloadLifecycle.cfg)
- [Mermaid source](DownloadLifecycle.mmd)
- [Statechart view](../../scripts/download-lifecycle/view.ts)

Run `pnpm check:models DownloadLifecycle` from the repository root.
The [replay](../../scripts/download-lifecycle/replay.ts) drives `downloadReleaseAssets` through 38 input schedules with controlled requests and response streams.
Either asset can fail at the request, fail during the body read, or succeed.
After each input, the replay checks both cancellation signals and whether the operation is still pending, returned the ordered payloads, or rejected with the original error.
It lets the other asset settle independently after cancellation.
The [shared model notes](../../../../../plugins/observability-assets/tests/promtool/model/README.md#download-lifecycle) describe the two-asset bound and why the model does not prove network cancellation.
