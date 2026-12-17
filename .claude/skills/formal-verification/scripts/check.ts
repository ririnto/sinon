import { models, runTlc } from "./tlc.ts";

const [selected, ...args] = process.argv.slice(2);
const matching = models.filter(
  ({ name }) => selected === undefined || selected === name
);
if (matching.length === 0) {
  throw new Error("Choose ChildLifecycle or DownloadLifecycle.");
}
for (const model of matching) {
  const { status } = runTlc(model, args, false);
  if (status !== 0) {
    process.exitCode ??= status;
  }
}
