import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

using output = mkdtempDisposableSync(path.join(tmpdir(), "sinon-storybook-"));
const { error, status } = spawnSync(
  "storybook",
  ["build", "--test", "--output-dir", output.path],
  {
    env: { ...process.env, STORYBOOK_DISABLE_TELEMETRY: "1" },
    stdio: "inherit"
  }
);
if (error) {
  throw error;
}
process.exitCode = status ?? 1;
