import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtempDisposable,
  readFile,
  readdir,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { configureBaseline } from "../../plugins/harness/scripts/configure.ts";
import { materializeSample } from "../../plugins/harness/scripts/materialize-sample.ts";
import { readUltraciteResult } from "../../plugins/harness/tests/ultracite-fixture.ts";

const root = path.resolve(import.meta.dirname, "../..");
const run = (directory: string, args: string[]): void => {
  execFileSync("pnpm", ["--dir", directory, ...args], { stdio: "inherit" });
};
{
  await using sample = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-workspace-")
  );
  await materializeSample("pnpm-workspace", sample.path);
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
  const buildTemp = path.join(directory, "storybook-temp");
  await mkdir(buildTemp);
  const checkBuild = () =>
    spawnSync("pnpm", ["--dir", directory, "check:storybook"], {
      encoding: "utf-8",
      env: {
        ...process.env,
        TEMP: buildTemp,
        TMP: buildTemp,
        TMPDIR: buildTemp
      }
    });
  const validBuild = checkBuild();
  process.stdout.write(validBuild.stdout ?? "");
  process.stderr.write(validBuild.stderr ?? "");
  const remainingAfterBuild = await readdir(buildTemp);
  if (validBuild.status !== 0 || remainingAfterBuild.length > 0) {
    throw (
      validBuild.error ??
      new Error(
        `Storybook validation or cleanup failed for ${renderer} (status ${validBuild.status}, remaining: ${remainingAfterBuild.join(", ")}).`
      )
    );
  }
  const boundary = path.join("src", "type-aware-boundary.ts");
  await writeFile(
    path.join(directory, boundary),
    [
      'const count: number = "wrong";',
      'const decoded: { count: number } = JSON.parse("{}");',
      "JSON.stringify([count, decoded]);",
      "void Promise.resolve();",
      ""
    ].join("\n")
  );
  const { status, diagnostics } = readUltraciteResult(
    spawnSync("pnpm", [
      "--dir",
      directory,
      "check:ultracite",
      "--format",
      "json"
    ])
  );
  const expected = [
    ["typescript(TS2322)", "error"],
    ["typescript(no-floating-promises)", "error"],
    ["typescript(no-unsafe-assignment)", "error"]
  ];
  if (
    status !== 1 ||
    !expected.every(([rule, level]) =>
      diagnostics.some(
        ({ code, filename, severity }) =>
          code === rule &&
          severity === level &&
          filename !== undefined &&
          path.normalize(filename) === boundary
      )
    )
  ) {
    throw new Error(
      `Missing expected type diagnostics for ${boundary}: ${JSON.stringify(diagnostics)}`
    );
  }
  if (renderer === "html") {
    await writeFile(
      path.join(directory, "src/button.stories.js"),
      "export const Broken = ;\n"
    );
    const invalidBuild = checkBuild();
    const remainingAfterFailure = await readdir(buildTemp);
    if (
      invalidBuild.status !== 1 ||
      !`${invalidBuild.stdout}${invalidBuild.stderr}`.includes(
        "button.stories.js"
      ) ||
      remainingAfterFailure.length > 0
    ) {
      throw (
        invalidBuild.error ??
        new Error(
          "Storybook must reject the invalid story and clean up its build output."
        )
      );
    }
  }
};
await Promise.all([checkRenderer("html"), checkRenderer("react")]);
