import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtempDisposable,
  readFile,
  readdir,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";
import { parseDocument } from "yaml";

const pluginRoot = path.resolve(import.meta.dirname, "..");

const copyFrontendInstaller = async (plugin: string) => {
  await mkdir(path.join(plugin, "tooling"), { recursive: true });
  await Promise.all(
    ["scripts", "tooling/pnpm", "tooling/react", "tooling/frontend"].map(
      async (relative) => {
        await cp(path.join(pluginRoot, relative), path.join(plugin, relative), {
          recursive: true
        });
      }
    )
  );
};

const runInstaller = (plugin: string, target: string) =>
  spawnSync(
    process.execPath,
    [
      path.join(plugin, "scripts/configure.ts"),
      "--target",
      target,
      "--profile",
      "react",
      "--typescript-profile",
      "vue",
      "--eligibility",
      "eligible",
      "--non-interactive"
    ],
    { cwd: target, encoding: "utf-8" }
  );

test("standalone installer parses and merges YAML mappings independently of formatting", async () => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-structured-")
  );
  const plugin = path.join(fixture.path, "plugin");
  const target = path.join(fixture.path, "target");
  await copyFrontendInstaller(plugin);
  await mkdir(target);
  await writeFile(
    path.join(plugin, "tooling/pnpm/pnpm-workspace.fragment.yaml"),
    [
      "# YAML flow maps, quoted keys, and comments are valid inputs.",
      'catalog: { "react": "^19.3.1", "custom": "colon: value", "__proto__": "safe" }',
      'overrides: { "example>dependency": "^1.0.0" }',
      ""
    ].join("\n")
  );
  const compilerOptions = {
    paths: { "@quoted/*": ['./src/quote"d/*', "./src/한글/*"] }
  };
  await writeFile(
    path.join(plugin, "tooling/pnpm/tsconfig.fragment.json"),
    JSON.stringify({ compilerOptions })
  );
  const result = runInstaller(plugin, target);
  expect(result.status, result.stderr).toBe(0);
  const document = parseDocument(
    await readFile(path.join(target, "pnpm-workspace.yaml"), "utf-8"),
    { uniqueKeys: true }
  );
  expect(document.errors).toEqual([]);
  const workspace: unknown = document.toJS();
  expect(workspace).toMatchObject({
    catalog: { react: "^19.3.1", custom: "colon: value" },
    catalogs: { vue: { typescript: "npm:@typescript/typescript6@^6.0.2" } },
    overrides: { "example>dependency": "^1.0.0" }
  });
  expect(document.getIn(["catalog", "__proto__"])).toBe("safe");
  const tsconfigSource = await readFile(
    path.join(target, "tsconfig.json"),
    "utf-8"
  );
  const tsconfig: unknown = JSON.parse(tsconfigSource);
  const formatter = path.resolve(pluginRoot, "../../node_modules/.bin/oxfmt");
  const formatConfig = path.join(pluginRoot, "tooling/pnpm/oxfmt.profile.ts");
  const checkedConfig = spawnSync(
    formatter,
    ["--check", "--config", formatConfig, path.join(target, "tsconfig.json")],
    { encoding: "utf-8" }
  );
  expect(
    checkedConfig.status,
    checkedConfig.stdout + checkedConfig.stderr
  ).toBe(0);
  const otherJson = path.join(fixture.path, "other.json");
  await writeFile(
    otherJson,
    `${JSON.stringify({ values: [1, 2] }, null, 2)}\n`
  );
  const checkedOther = spawnSync(
    formatter,
    ["--check", "--config", formatConfig, otherJson],
    { encoding: "utf-8" }
  );
  expect(checkedOther.status).toBe(1);
  expect(tsconfig).toMatchObject({
    compilerOptions,
    extends: "@vue/tsconfig/tsconfig.dom.json",
    include: ["**/*", "**/.*/**/*"]
  });
  const second = runInstaller(plugin, target);
  expect(second.status, second.stderr).toBe(0);
  expect(JSON.parse(second.stdout)).toMatchObject({ created: [] });
});

test("keeps formatter-equivalent tsconfig on repeat and rejects changed values", async () => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-native-json-")
  );
  const plugin = path.join(fixture.path, "plugin");
  const target = path.join(fixture.path, "target");
  await copyFrontendInstaller(plugin);
  await mkdir(target);
  await writeFile(
    path.join(plugin, "tooling/pnpm/tsconfig.fragment.json"),
    '{"compilerOptions":{"maxNodeModuleJsDepth":-0,"plugins":[{"name":"test","value":1e21,"unbounded":1e999}],"paths":{"@*":["./a.ts"],"@*x":["./b.ts"]}}}'
  );
  const first = runInstaller(plugin, target);
  expect(first.status, first.stderr).toBe(0);
  const file = path.join(target, "tsconfig.json");
  const initial = await readFile(file, "utf-8");
  const expected: unknown = JSON.parse(initial);
  expect(initial).toBe(`${JSON.stringify(expected, null, 2)}\n`);
  expect(expected).toMatchObject({
    compilerOptions: {
      maxNodeModuleJsDepth: 0,
      plugins: [{ unbounded: null, value: 1e21 }]
    }
  });
  const formatter = path.resolve(pluginRoot, "../../node_modules/.bin/oxfmt");
  const config = path.join(pluginRoot, "tooling/pnpm/oxfmt.profile.ts");
  const check = () =>
    spawnSync(formatter, ["--check", "--config", config, file], {
      encoding: "utf-8"
    });
  expect(check().status).toBe(1);
  const fix = spawnSync(formatter, ["--config", config, file], {
    encoding: "utf-8"
  });
  expect(fix.status, fix.stdout + fix.stderr).toBe(0);
  expect(check().status).toBe(0);
  const formatted = await readFile(file, "utf-8");
  expect(JSON.parse(formatted)).toEqual(expected);
  const repeat = runInstaller(plugin, target);
  expect(repeat.status, repeat.stderr).toBe(0);
  expect(await readFile(file, "utf-8")).toBe(formatted);
  const reorderedConfig = {
    compilerOptions: {
      maxNodeModuleJsDepth: 0,
      plugins: [{ name: "test", value: 1e21, unbounded: null }],
      paths: { "@*x": ["./b.ts"], "@*": ["./a.ts"] },
      allowJs: true
    },
    extends: "@vue/tsconfig/tsconfig.dom.json",
    include: ["**/*", "**/.*/**/*"]
  };
  expect(reorderedConfig).toEqual(expected);
  const installedFiles = await readdir(target);
  const expectRejectionWithoutChanges = async (source: string) => {
    await writeFile(file, source);
    const rejected = runInstaller(plugin, target);
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(await readFile(file, "utf-8")).toBe(source);
    const remainingFiles = await readdir(target);
    expect(remainingFiles.toSorted()).toEqual(installedFiles.toSorted());
  };
  await expectRejectionWithoutChanges(
    `${JSON.stringify(reorderedConfig, null, 2)}\n`
  );
  await expectRejectionWithoutChanges(
    '{"compilerOptions": {"maxNodeModuleJsDepth": 1}}\n'
  );
});

test.each([
  [
    "duplicate YAML key",
    'catalog: {react: "^19.3.1", react: "^19.3.1"}\noverrides: {}\n'
  ],
  [
    "numeric catalog key collision",
    'catalog: {12: "^1", "12": "^2"}\noverrides: {}\n'
  ],
  ["numeric override key", 'catalog: {}\noverrides: {12: "^1"}\n'],
  ["complex mapping key", 'catalog: {? [one, two]: "^1"}\noverrides: {}\n'],
  ["invalid catalog value", "catalog: {react: 12}\noverrides: {}\n"],
  ["empty catalog value", 'catalog: {react: ""}\noverrides: {}\n'],
  ["unknown YAML tag", "catalog: {react: !unknown value}\noverrides: {}\n"],
  ["unexpected workspace field", "catalog: {}\noverrides: {}\nunknown: {}\n"],
  [
    "conflicting fragment versions",
    'catalog: {react: "^18.0.0"}\noverrides: {}\n'
  ],
  ["malformed YAML", "catalog: [\noverrides: {}\n"]
])("standalone installer rejects %s before writing", async (_name, source) => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-structured-")
  );
  const plugin = path.join(fixture.path, "plugin");
  const target = path.join(fixture.path, "target");
  await copyFrontendInstaller(plugin);
  await mkdir(target);
  await writeFile(
    path.join(plugin, "tooling/pnpm/pnpm-workspace.fragment.yaml"),
    source
  );
  const result = runInstaller(plugin, target);
  expect(result.status).toBe(1);
  expect(result.stderr).not.toBe("");
  expect(await readdir(target)).toEqual([]);
});

test.each(["not JSON", '{"compilerOptions": []}'])(
  "standalone installer rejects invalid TypeScript configuration before writing",
  async (source) => {
    await using fixture = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-structured-")
    );
    const plugin = path.join(fixture.path, "plugin");
    const target = path.join(fixture.path, "target");
    await copyFrontendInstaller(plugin);
    await mkdir(target);
    await writeFile(
      path.join(plugin, "tooling/pnpm/tsconfig.fragment.json"),
      source
    );
    const result = runInstaller(plugin, target);
    expect(result.status).toBe(1);
    expect(result.stderr).not.toBe("");
    expect(await readdir(target)).toEqual([]);
  }
);

test.each([
  "catalog: {react: '^18.0.0'}\n",
  "catalog: {12: '^1', '12': '^2'}\n",
  "catalog: [\n"
])(
  "conflicting existing workspaces are retained without other writes",
  async (source) => {
    await using fixture = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-structured-")
    );
    const plugin = path.join(fixture.path, "plugin");
    const target = path.join(fixture.path, "target");
    await copyFrontendInstaller(plugin);
    await mkdir(target);
    await writeFile(path.join(target, "pnpm-workspace.yaml"), source);
    const result = runInstaller(plugin, target);
    expect(result.status).toBe(1);
    expect(await readdir(target)).toEqual(["pnpm-workspace.yaml"]);
    expect(
      await readFile(path.join(target, "pnpm-workspace.yaml"), "utf-8")
    ).toBe(source);
  }
);

test("retains a semantically identical workspace produced by the previous installer", async () => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-structured-")
  );
  const plugin = path.join(fixture.path, "plugin");
  const target = path.join(fixture.path, "target");
  await copyFrontendInstaller(plugin);
  await mkdir(target);
  const first = runInstaller(plugin, target);
  expect(first.status, first.stderr).toBe(0);
  const allowBuilds = await readFile(
    path.join(plugin, "tooling/pnpm/allow-builds.fragment.yaml"),
    "utf-8"
  );
  const base = await readFile(
    path.join(plugin, "tooling/pnpm/pnpm-workspace.fragment.yaml"),
    "utf-8"
  );
  const react = await readFile(
    path.join(plugin, "tooling/react/pnpm-workspace.fragment.yaml"),
    "utf-8"
  );
  const vue = await readFile(
    path.join(plugin, "tooling/pnpm/vue.pnpm-workspace.fragment.yaml"),
    "utf-8"
  );
  const oldWorkspace =
    allowBuilds +
    base +
    react.replace(/^catalog:\n/u, "") +
    vue
      .replace("catalog:\n", "catalogs:\n  vue:\n")
      .replace('  "@typescript/native":', '    "@typescript/native":')
      .replace("  typescript:", "    typescript:");
  const workspaceFile = path.join(target, "pnpm-workspace.yaml");
  await writeFile(workspaceFile, oldWorkspace);
  const second = runInstaller(plugin, target);
  expect(second.status, second.stderr).toBe(0);
  expect(JSON.parse(second.stdout)).toMatchObject({ created: [] });
  expect(await readFile(workspaceFile, "utf-8")).toBe(oldWorkspace);
});
