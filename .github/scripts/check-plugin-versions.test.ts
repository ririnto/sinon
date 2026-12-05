import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, onTestFinished, test } from "vitest";

const claudeCatalog = ".claude-plugin/marketplace.json";
const codexCatalog = ".agents/plugins/marketplace.json";
const claudeManifest = "plugins/example/.claude-plugin/plugin.json";
const codexManifest = "plugins/example/.codex-plugin/plugin.json";

test.each<
  [version: string | undefined, exit: number, conflictingVersion?: string]
>([
  ["2026.11.27.01", 1],
  ["2026.11.27", 1],
  ["2026.11.27-01", 1],
  ["2026.11.27-1.2", 1],
  ["2026.11.27-0", 1],
  [undefined, 1],
  ["2026.11.27-1", 0],
  ["2026.11.27-12", 0],
  ["2026.11.27-1", 1, "2026.11.27-12"]
])("plugin version %s exits %i", async (version, exit, conflictingVersion) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "sinon-plugin-versions-"));
  onTestFinished(async () => {
    await rm(fixture, { force: true, recursive: true });
  });
  const script = path.join(fixture, ".github/scripts/check-plugin-versions.ts");
  await mkdir(path.dirname(script), { recursive: true });
  await cp(path.join(import.meta.dirname, "check-plugin-versions.ts"), script);
  const plugin = { name: "example", version };
  const claudeOnly = { name: "claude-only", version: "2026.11.27-2" };
  const codexOnly = { name: "codex-only", version: "2026.11.27-3" };
  const external = {
    name: "external",
    source: { source: "url", url: "https://example.com/plugin.git" },
    version: "2.0.1"
  };
  const fixtures = {
    [codexCatalog]: {
      plugins: [
        { ...plugin, source: { path: "./plugins/example/", source: "local" } },
        {
          ...codexOnly,
          source: { path: "./plugins/codex-only", source: "local" }
        },
        external
      ]
    },
    [claudeCatalog]: {
      plugins: [
        { ...plugin, source: "./plugins/example" },
        { ...claudeOnly, source: "./plugins/claude-only" },
        external
      ],
      version
    },
    [claudeManifest]: { ...plugin, version: conflictingVersion ?? version },
    [codexManifest]: plugin,
    "plugins/claude-only/.claude-plugin/plugin.json": claudeOnly,
    "plugins/codex-only/.codex-plugin/plugin.json": codexOnly
  };
  await Promise.all(
    Object.entries(fixtures).map(async ([file, contents]) => {
      const target = path.join(fixture, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, JSON.stringify(contents));
    })
  );
  const result = spawnSync(process.execPath, [script], { encoding: "utf-8" });
  expect(result.status).toBe(exit);
  if (conflictingVersion === undefined) {
    expect(result.stderr.trim().split("\n").filter(Boolean).toSorted()).toEqual(
      exit === 0
        ? []
        : [
            `${codexCatalog} plugins[0]`,
            `${claudeCatalog} plugins[0]`,
            claudeCatalog,
            claudeManifest,
            codexManifest
          ].map(
            (location) =>
              `${location}: expected version in yyyy.MM.dd-seq format`
          )
    );
  } else {
    expect(result.stderr).toContain("plugins/example: conflicting versions");
    expect(result.stderr).toContain(
      `${claudeManifest} = ${conflictingVersion}`
    );
    expect(result.stderr).toContain(`${codexManifest} = ${version}`);
    expect(result.stderr).toContain(`${claudeCatalog} plugins[0] = ${version}`);
    expect(result.stderr).toContain(`${codexCatalog} plugins[0] = ${version}`);
  }
});

test("rejects local plugin identity and layout mismatches", async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), "sinon-plugin-layout-"));
  onTestFinished(async () => {
    await rm(fixture, { force: true, recursive: true });
  });
  const script = path.join(fixture, ".github/scripts/check-plugin-versions.ts");
  await mkdir(path.dirname(script), { recursive: true });
  await cp(path.join(import.meta.dirname, "check-plugin-versions.ts"), script);
  const version = "2026.11.27-1";
  const files = {
    [claudeCatalog]: {
      plugins: [
        { name: "example", source: "./plugins/../plugins/example", version },
        { name: "..", source: "./plugins/..", version }
      ],
      version
    },
    [codexCatalog]: {
      plugins: [
        {
          name: "example",
          source: { path: "./plugins/example", source: "local" },
          version
        },
        {
          name: "missing",
          source: { path: "./plugins/missing", source: "local" },
          version
        }
      ]
    },
    [claudeManifest]: { name: "wrong-name", version },
    "plugins/example/plugin.json": { name: "example", version }
  };
  await Promise.all(
    Object.entries(files).map(async ([file, contents]) => {
      const target = path.join(fixture, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, JSON.stringify(contents));
    })
  );
  const result = spawnSync(process.execPath, [script], { encoding: "utf-8" });
  expect(result.status).toBe(1);
  expect(result.stderr.trim().split("\n")).toEqual([
    `${claudeManifest}: set name to the package directory name example`,
    "plugins/example/plugin.json: place the Codex manifest in .codex-plugin/plugin.json",
    `${claudeCatalog} plugins[0]: use ./plugins/<name> as the local source`,
    `${claudeCatalog} plugins[1]: use ./plugins/<name> as the local source`,
    `${codexCatalog} plugins[0]: add .codex-plugin/plugin.json to the local package`,
    `${codexCatalog} plugins[1]: use an existing package directory inside plugins/`
  ]);
});
