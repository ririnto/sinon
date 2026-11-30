/// <reference types="node" />

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const allowlist: unknown = JSON.parse(
  readFileSync(
    new URL("typescript-script-allowlist.json", import.meta.url),
    "utf-8"
  )
);
if (
  typeof allowlist !== "object" ||
  allowlist === null ||
  Array.isArray(allowlist) ||
  Object.entries(allowlist).some(
    ([file, reason]) =>
      !(file.endsWith(".cjs") || file.endsWith(".mjs")) ||
      typeof reason !== "string" ||
      reason.trim() === ""
  )
) {
  throw new Error(
    "Expected an allowlist of script paths with nonempty reasons."
  );
}

const files = execFileSync(
  "git",
  [
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    "*.cjs",
    "*.mjs"
  ],
  { encoding: "utf-8" }
);
for (const file of new Set(files.split("\0"))) {
  if (file !== "" && !Object.hasOwn(allowlist, file)) {
    process.stderr.write(
      `${JSON.stringify(file)}: use a TypeScript script or record the reason in scripts/typescript-script-allowlist.json.\n`
    );
    process.exitCode = 1;
  }
}
