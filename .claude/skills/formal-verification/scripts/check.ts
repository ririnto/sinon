import assert from "node:assert/strict";

import { replayChild } from "./child-lifecycle/replay.ts";
import { replayDownload } from "./download-lifecycle/replay.ts";
import { schedules } from "./replay.ts";
import { models, runTlc } from "./tlc.ts";

const [selected, ...args] = process.argv.slice(2);
const matching = models.filter(
  ({ name }) => selected === undefined || selected === name
);
if (matching.length === 0) {
  throw new Error("Choose ChildLifecycle or DownloadLifecycle.");
}
await Array.fromAsync(matching, async (model) => {
  const { status, graph } = runTlc(model, args, args.length === 0);
  if (status !== 0) {
    process.exitCode ??= status;
  } else if (graph !== undefined) {
    const download = model.name === "DownloadLifecycle";
    const paths = schedules(
      graph,
      download
        ? ["AggregateReject", "AggregateFulfill", "Abort", "Throw", "Return"]
        : ["Finish"]
    );
    assert.equal(paths.length, download ? 38 : 202);
    await Array.fromAsync(paths, download ? replayDownload : replayChild);
    console.log(
      `Replayed ${paths.length} ${model.name} schedules against the runner.`
    );
  }
});
