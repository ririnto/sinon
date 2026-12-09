import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageFile = new URL(import.meta.resolve("storybook/package.json"));
/**
 * @type {unknown}
 */
const manifest = JSON.parse(readFileSync(packageFile, "utf-8"));
if (typeof manifest !== "object" || manifest === null || !("bin" in manifest)) {
  throw new TypeError("Storybook package manifest has no bin entry.");
}
const { bin } = manifest;
const entry =
  typeof bin === "object" && bin !== null && "storybook" in bin
    ? bin.storybook
    : bin;
if (typeof entry !== "string") {
  throw new TypeError("Storybook bin entry must name a file.");
}

using scratch = mkdtempDisposableSync(path.join(tmpdir(), "sinon-storybook-"));
const { error, status } = spawnSync(
  process.execPath,
  [
    fileURLToPath(new URL(entry, packageFile)),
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
