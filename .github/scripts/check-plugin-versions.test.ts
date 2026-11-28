import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, onTestFinished, test } from "vitest";

test.each([
  ["2026.11.27.01", 1],
  ["2026.11.27", 1],
  ["2026.11.27-01", 1],
  ["2026.11.27-1.2", 1],
  ["2026.11.27-0", 1],
  [undefined, 1],
  ["2026.11.27-1", 0],
  ["2026.11.27-12", 0]
])("plugin version %s exits %i", async (version, exit) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "sinon-plugin-versions-"));
  onTestFinished(async () => {
    await rm(fixture, { force: true, recursive: true });
  });
  const script = path.join(fixture, ".github/scripts/check-plugin-versions.ts");
  await mkdir(path.dirname(script), { recursive: true });
  await cp(path.join(import.meta.dirname, "check-plugin-versions.ts"), script);
  const plugin = { name: "example", version };
  const external = {
    name: "external",
    source: { source: "url", url: "https://example.com/plugin.git" },
    version: "2.0.1"
  };
  const fixtures = {
    ".agents/plugins/marketplace.json": {
      plugins: [
        { ...plugin, source: { path: "./plugins/example", source: "local" } },
        external
      ]
    },
    ".claude-plugin/marketplace.json": {
      plugins: [{ ...plugin, source: "./plugins/example" }, external],
      version
    },
    "plugins/example/.claude-plugin/plugin.json": plugin,
    "plugins/example/.codex-plugin/plugin.json": plugin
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
  expect(result.stderr.trim().split("\n").filter(Boolean).toSorted()).toEqual(
    exit === 0
      ? []
      : [
          ".agents/plugins/marketplace.json plugins[0]",
          ".claude-plugin/marketplace.json plugins[0]",
          ".claude-plugin/marketplace.json",
          "plugins/example/.claude-plugin/plugin.json",
          "plugins/example/.codex-plugin/plugin.json"
        ].map(
          (location) => `${location}: expected version in yyyy.MM.dd-seq format`
        )
  );
});
