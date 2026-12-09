import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const canonical = path.join(root, "rules");
const profile = path.join(root, "plugins/harness/tooling/pnpm/rules");
// table-separators is excluded because rules/table-separators.ts re-exports the
// profile implementation, so there is no duplicate copy to compare.
const shared = [
  "markdown-prose.ts",
  "no-box-drawing.LICENSE",
  "no-box-drawing.test.ts",
  "no-box-drawing.ts",
  "no-em-dash.LICENSE",
  "no-em-dash.test.ts",
  "no-em-dash.ts"
];

let drifted = false;
for (const file of shared) {
  const source = readFileSync(path.join(canonical, file));
  const copy = readFileSync(path.join(profile, file));
  if (!source.equals(copy)) {
    process.stderr.write(
      `${file} differs between rules/ and the pnpm profile.\n`
    );
    drifted = true;
  }
}
if (drifted) {
  process.stderr.write(
    "Restore the shared copy or update both sources together.\n"
  );
  process.exitCode = 1;
}
