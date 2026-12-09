import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

using scratch = mkdtempDisposableSync(path.join(tmpdir(), "sinon-storybook-"));
const { error, status } = spawnSync(
  "storybook",
  [
    "build",
    "--test",
    "--disable-telemetry",
    "--output-dir",
    path.join(scratch.path, "output")
  ],
  {
    env: {
      ...process.env,
      TEMP: scratch.path,
      TMP: scratch.path,
      TMPDIR: scratch.path
    },
    stdio: "inherit"
  }
);
if (error) {
  throw error;
}
process.exitCode = status ?? 1;
