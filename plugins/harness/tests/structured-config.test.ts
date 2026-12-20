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
  await cp(pluginRoot, plugin, { recursive: true });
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
  const tsconfig: unknown = JSON.parse(
    await readFile(path.join(target, "tsconfig.json"), "utf-8")
  );
  expect(tsconfig).toMatchObject({
    compilerOptions,
    extends: "@vue/tsconfig/tsconfig.dom.json",
    include: ["**/*", "**/.*/**/*"]
  });
  const second = runInstaller(plugin, target);
  expect(second.status, second.stderr).toBe(0);
  expect(JSON.parse(second.stdout)).toMatchObject({ created: [] });
});

test.each([
  [
    "duplicate YAML key",
    'catalog: {react: "^19.3.1", react: "^19.3.1"}\noverrides: {}\n'
  ],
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
  await cp(pluginRoot, plugin, { recursive: true });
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
    await cp(pluginRoot, plugin, { recursive: true });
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
