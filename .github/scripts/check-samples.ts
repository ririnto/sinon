import { execFileSync } from "node:child_process";
import { mkdtempDisposable, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const harness = path.resolve(import.meta.dirname, "../../plugins/harness");
for (const entry of await readdir(path.join(harness, "samples"), {
  withFileTypes: true
})) {
  if (entry.isDirectory()) {
    await using sample = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-sample-")
    );
    process.stdout.write(`Checking independent sample: ${entry.name}\n`);
    execFileSync(
      process.execPath,
      [
        path.join(harness, "scripts/materialize-sample.ts"),
        "--sample",
        entry.name,
        "--target",
        sample.path
      ],
      { stdio: "inherit" }
    );
    execFileSync("pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"], {
      cwd: sample.path,
      stdio: "inherit"
    });
    if (entry.name === "pnpm-workspace") {
      execFileSync("pnpm", ["check:ultracite"], {
        cwd: sample.path,
        stdio: "inherit"
      });
    }
  }
}
