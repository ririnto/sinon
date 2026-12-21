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
import { readUltraciteResult } from "../../plugins/harness/tests/ultracite-fixture.ts";

const root = path.resolve(import.meta.dirname, "../..");
const run = (directory: string, args: string[]): void => {
  execFileSync("pnpm", ["--dir", directory, ...args], { stdio: "inherit" });
};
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
const [renderer] = process.argv.slice(2);
if (renderer !== "html" && renderer !== "react" && renderer !== "react-vue") {
  throw new Error("Specify the html, react, or react-vue renderer.");
}
await using fixture = await mkdtempDisposable(
  path.join(tmpdir(), "sinon-consumer-")
);
const directory = fixture.path;
await configureBaseline(
  directory,
  renderer === "html" ? "frontend" : "react",
  "eligible",
  renderer === "react-vue" ? "vue" : undefined
);
const manifest: unknown = JSON.parse(
  await readFile(path.join(directory, "package.json"), "utf-8")
);
if (typeof manifest !== "object" || manifest === null) {
  throw new TypeError("Expected a generated manifest");
}
const devDependencies =
  "devDependencies" in manifest &&
  typeof manifest.devDependencies === "object" &&
  manifest.devDependencies !== null
    ? manifest.devDependencies
    : {};
const consumerManifest = {
  ...manifest,
  packageManager: source.packageManager,
  ...(renderer === "react-vue"
    ? {
        devDependencies: {
          ...devDependencies,
          vue: "^3.5.48",
          "vue-tsc": "^3.4.3"
        }
      }
    : {})
};
await writeFile(
  path.join(directory, "package.json"),
  `${JSON.stringify(consumerManifest, null, 2)}\n`
);
await mkdir(path.join(directory, "src"));
const storyName =
  renderer === "react-vue" ? "button.stories.tsx" : "button.stories.ts";
const storyPath = path.join(directory, "src", storyName);
await copyFile(
  path.join(
    root,
    "plugins/harness/tests/fixtures/storybook",
    renderer,
    storyName
  ),
  storyPath
);
run(directory, ["install", "--ignore-scripts"]);
if (renderer === "react-vue") {
  await copyFile(
    path.join(
      root,
      "plugins/harness/tests/fixtures/storybook/react-vue/example.vue"
    ),
    path.join(directory, "src/example.vue")
  );
  await copyFile(
    path.join(
      root,
      "plugins/harness/tests/fixtures/storybook/react-vue/vue-thing.tsx"
    ),
    path.join(directory, "src/vue-thing.tsx")
  );
}
run(directory, ["check:design"]);
run(directory, ["check:ultracite"]);
run(directory, ["exec", "tsc"]);
if (renderer === "react-vue") {
  run(directory, ["exec", "vue-tsc", "--noEmit"]);
  const vueFile = path.join(directory, "src/example.vue");
  const validVue = await readFile(vueFile, "utf-8");
  await writeFile(
    vueFile,
    validVue.replace("</script>", 'const invalid: number = "bad";\n</script>')
  );
  const invalidVue = spawnSync(
    "pnpm",
    ["--dir", directory, "exec", "vue-tsc", "--noEmit"],
    { encoding: "utf-8" }
  );
  if (
    invalidVue.status !== 2 ||
    !`${invalidVue.stdout}${invalidVue.stderr}`.includes("TS2322")
  ) {
    throw (
      invalidVue.error ??
      new Error(
        "Vue type checking must reject an invalid single-file component."
      )
    );
  }
  await writeFile(vueFile, validVue);
  const viteFixture = path.join(directory, "verify-vite.mjs");
  await copyFile(
    path.join(
      root,
      "plugins/harness/tests/fixtures/storybook/react-vue/verify-vite.mjs"
    ),
    viteFixture
  );
  run(directory, ["exec", "node", viteFixture]);
}
if (renderer === "react") {
  const fixtureRoot = path.join(
    root,
    "plugins/harness/tests/fixtures/storybook/react"
  );
  await copyFile(
    path.join(fixtureRoot, "compiler-fixture.tsx"),
    path.join(directory, "src/compiler-fixture.tsx")
  );
  await copyFile(
    path.join(fixtureRoot, "verify-vite.mjs"),
    path.join(directory, "verify-vite.mjs")
  );
  run(directory, ["exec", "node", "verify-vite.mjs"]);
}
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
  spawnSync("pnpm", ["--dir", directory, "check:ultracite", "--format", "json"])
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
await writeFile(storyPath, "export const Broken = ;\n");
const invalidBuild = checkBuild();
const remainingAfterFailure = await readdir(buildTemp);
if (
  invalidBuild.status !== 1 ||
  !`${invalidBuild.stdout}${invalidBuild.stderr}`.includes(storyName) ||
  remainingAfterFailure.length > 0
) {
  throw (
    invalidBuild.error ??
    new Error(
      "Storybook must reject the invalid story and clean up its build output."
    )
  );
}
