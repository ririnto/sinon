import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtempDisposable,
  readFile,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { configureBaseline } from "../../plugins/harness/scripts/configure.ts";
import { readUltraciteResult } from "../../plugins/harness/tests/ultracite-fixture.ts";

const root = path.resolve(import.meta.dirname, "../..");
const run = (directory: string, args: string[]): void => {
  execFileSync("pnpm", ["--dir", directory, ...args], { stdio: "inherit" });
};
{
  await using sample = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-workspace-")
  );
  const relative = "plugins/harness/samples/pnpm-workspace";
  const files = execFileSync("git", ["ls-files", "-z", "--", relative], {
    cwd: root,
    encoding: "utf-8"
  });
  for (const file of files.split("\0").filter(Boolean)) {
    const destination = path.join(sample.path, path.relative(relative, file));
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(path.join(root, file), destination);
  }
  run(sample.path, ["install", "--frozen-lockfile", "--ignore-scripts"]);
  run(sample.path, ["check:ultracite"]);
}
const source: unknown = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf-8")
);
if (
  typeof source !== "object" ||
  source === null ||
  !("packageManager" in source) ||
  typeof source.packageManager !== "string"
) {
  throw new TypeError("Expected the repository package manager");
}
const checkRenderer = async (renderer: "html" | "react"): Promise<void> => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-consumer-")
  );
  const directory = fixture.path;
  await configureBaseline(
    directory,
    renderer === "html" ? "frontend" : "react",
    "eligible"
  );
  const manifest: unknown = JSON.parse(
    await readFile(path.join(directory, "package.json"), "utf-8")
  );
  if (typeof manifest !== "object" || manifest === null) {
    throw new TypeError("Expected a generated manifest");
  }
  await writeFile(
    path.join(directory, "package.json"),
    `${JSON.stringify({ ...manifest, packageManager: source.packageManager }, null, 2)}\n`
  );
  await mkdir(path.join(directory, "src"));
  await copyFile(
    path.join(
      root,
      `plugins/harness/tests/fixtures/storybook/${renderer}/button.stories.js`
    ),
    path.join(directory, "src/button.stories.js")
  );
  run(directory, ["install", "--ignore-scripts"]);
  run(directory, ["check:ultracite"]);
  run(directory, ["check:storybook"]);
  const boundary = path.join("src", "type-aware-boundary.ts");
  await writeFile(path.join(directory, boundary), "void Promise.resolve();\n");
  const { status, diagnostics } = readUltraciteResult(
    spawnSync("pnpm", [
      "--dir",
      directory,
      "check:ultracite",
      "--format",
      "json"
    ])
  );
  if (
    status !== 1 ||
    !diagnostics.some(
      ({ code, filename }) =>
        code === "typescript(no-floating-promises)" &&
        filename !== undefined &&
        path.normalize(filename) === boundary
    )
  ) {
    throw new Error(
      `Missing no-floating-promises diagnostic for ${boundary}: ${JSON.stringify(diagnostics)}`
    );
  }
};
await checkRenderer("html");
await checkRenderer("react");
