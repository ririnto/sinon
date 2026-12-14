import { execFileSync } from "node:child_process";
import {
  mkdtempDisposableSync,
  readFileSync,
  symlinkSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const profile = path.join(root, "plugins/harness/tooling/pnpm");
const output = path.join(profile, "runtime/no-sensitive-content.js");
using temporary = mkdtempDisposableSync(path.join(tmpdir(), "sinon-rule-"));
const generated = path.join(temporary.path, path.basename(output));
execFileSync(
  "tsc",
  [
    "--ignoreConfig",
    "--outDir",
    temporary.path,
    path.join(profile, "rules/no-sensitive-content.ts")
  ],
  { stdio: "inherit" }
);
symlinkSync(
  path.join(root, "node_modules"),
  path.join(temporary.path, "node_modules"),
  "junction"
);
execFileSync("pnpm", ["fix:ultracite", generated], { stdio: "inherit" });
const contents = readFileSync(generated);
if (process.argv.includes("--write")) {
  writeFileSync(output, contents);
} else if (!contents.equals(readFileSync(output))) {
  process.stderr.write(
    "The packaged sensitive-content rule is out of sync. Run pnpm fix:sensitive-content.\n"
  );
  process.exitCode = 1;
}
