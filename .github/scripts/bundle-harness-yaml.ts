import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "../..");
const output = path.join(root, "plugins/harness/scripts/vendor/yaml.cjs");
const result = await build({
  absWorkingDir: root,
  bundle: true,
  entryPoints: [".github/scripts/harness-yaml-entry.mjs"],
  format: "cjs",
  legalComments: "none",
  minify: true,
  platform: "node",
  target: "node24",
  write: false
});
const bundle = result.outputFiles[0]?.contents;
if (bundle === undefined) {
  throw new Error("Expected the bundled YAML parser.");
}
if (process.argv.includes("--write")) {
  await writeFile(output, bundle);
} else if (!Buffer.from(bundle).equals(await readFile(output))) {
  throw new Error(
    "The bundled YAML parser is out of date. Run pnpm fix:harness-yaml."
  );
}
