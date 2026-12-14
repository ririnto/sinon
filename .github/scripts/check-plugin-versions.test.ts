import { execFileSync, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";

import {
  fixtureEnvironment,
  waitForFixtureTasks
} from "../../plugins/harness/tests/fixture-command.ts";

const claudeCatalog = ".claude-plugin/marketplace.json";
const codexCatalog = ".agents/plugins/marketplace.json";
const claudeManifest = "plugins/example/.claude-plugin/plugin.json";
const codexManifest = "plugins/example/.codex-plugin/plugin.json";

const writeFiles = async (
  fixture: string,
  files: Readonly<Record<string, unknown>>
): Promise<void> => {
  await waitForFixtureTasks(
    Object.entries(files).map(async ([file, contents]) => {
      const target = path.join(fixture, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, JSON.stringify(contents));
    })
  );
};

const runCheck = async (
  fixtures: Readonly<Record<string, unknown>>,
  previous?: Readonly<Record<string, unknown>>
) => {
  await using temporary = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-plugin-versions-")
  );
  const fixture = temporary.path;
  const script = path.join(fixture, ".github/scripts/check-plugin-versions.ts");
  await mkdir(path.dirname(script), { recursive: true });
  await cp(path.join(import.meta.dirname, "check-plugin-versions.ts"), script);
  const args = [script];
  const env = {
    ...fixtureEnvironment(),
    GIT_CONFIG_GLOBAL: path.join(fixture, "fixture.gitconfig"),
    GIT_CONFIG_NOSYSTEM: "1",
    PLUGIN_RELEASE_BASE: ""
  };
  if (previous !== undefined) {
    await writeFiles(fixture, previous);
    const options = { cwd: fixture, encoding: "utf-8", env } as const;
    execFileSync(
      "git",
      ["init", "--quiet", "--object-format=sha1", "--template="],
      options
    );
    execFileSync("git", ["add", "."], options);
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "--quiet",
        "-m",
        "Base package"
      ],
      options
    );
    args.push(execFileSync("git", ["rev-parse", "HEAD"], options).trim());
  }
  await writeFiles(fixture, fixtures);
  if (previous !== undefined) {
    execFileSync("git", ["add", "."], { cwd: fixture, env });
  }
  return spawnSync(process.execPath, args, {
    encoding: "utf-8",
    env
  });
};

test.each<
  [version: string | undefined, exit: number, conflictingVersion?: string]
>([
  ["2026.11.27.01", 1],
  ["2026.11.27", 1],
  ["2026.11.27-01", 1],
  ["2026.11.27-1.2", 1],
  ["2026.11.27-0", 1],
  ["0999.11.27-1", 1],
  ["2026.01.20-1", 1],
  ["2026.12.01-1", 1],
  ["2026.13.27-1", 1],
  ["2026.11.31-1", 1],
  ["2026.4.31-1", 1],
  ["2026.2.29-1", 1],
  ["2100.2.29-1", 1],
  [undefined, 1],
  ["2026.1.2-1", 0],
  ["2026.1.12-12", 0],
  ["2026.12.1-1", 0],
  ["2028.2.29-1", 0],
  ["2000.2.29-1", 0],
  ["2026.11.27-1", 0],
  ["2026.11.27-12", 0],
  ["2026.11.27-1", 1, "2026.11.27-12"]
])("plugin version %s exits %i", async (version, exit, conflictingVersion) => {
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
        {
          name: "catalog-only",
          source: "./plugins/catalog-only",
          version: claudeOnly.version
        },
        external
      ],
      version
    },
    [claudeManifest]: { ...plugin, version: conflictingVersion ?? version },
    [codexManifest]: plugin,
    "plugins/catalog-only/settings.json": {},
    "plugins/claude-only/.claude-plugin/plugin.json": claudeOnly,
    "plugins/codex-only/.codex-plugin/plugin.json": codexOnly
  };
  const result = await runCheck(fixtures);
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
              `${location}: expected a valid date version in yyyy.M.d-seq format`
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

const release = { name: "example", version: "2026.11.27-1" };
test.each([
  ["./plugins/other", "example", "missing listing for plugins/example"],
  ["./plugins/example", "wrong", "expected example for plugins/example"],
  [
    "./plugins/example/.codex-plugin/plugin.json",
    "example",
    "expected a plugin directory"
  ],
  ["./plugins/missing", "example", "expected a plugin directory"],
  ["plugins/example", "example", "expected a relative local plugin path"],
  [
    "./plugins/../plugins/example",
    "example",
    "expected a relative local plugin path"
  ]
])("rejects Codex listing %s as %s", async (directory, name, diagnostic) => {
  const result = await runCheck({
    [claudeCatalog]: { plugins: [], version: release.version },
    [codexCatalog]: {
      plugins: [
        { ...release, name, source: { path: directory, source: "local" } }
      ]
    },
    [codexManifest]: release,
    "plugins/other/settings.json": {}
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(diagnostic);
});

test("rejects ambiguous install names within one catalog", async () => {
  const result = await runCheck({
    [claudeCatalog]: { plugins: [], version: release.version },
    [codexCatalog]: {
      plugins: ["example", "other"].map((directory) => ({
        ...release,
        source: { path: `./plugins/${directory}`, source: "local" }
      }))
    },
    [codexManifest]: release,
    "plugins/other/.codex-plugin/plugin.json": release
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("duplicate plugin name example");
});

test("requires shared local names to resolve to the same package", async () => {
  const result = await runCheck({
    [claudeCatalog]: {
      plugins: [{ ...release, source: "./plugins/other" }],
      version: release.version
    },
    [codexCatalog]: {
      plugins: [
        { ...release, source: { source: "local", path: "./plugins/example" } }
      ]
    },
    [codexManifest]: release,
    "plugins/other/settings.json": {}
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "identifies both plugins/other and plugins/example"
  );
});

test("rejects a malformed catalog-only Claude source", async () => {
  const result = await runCheck({
    [claudeCatalog]: {
      plugins: [{ ...release, source: "plugins/example" }],
      version: release.version
    },
    [codexCatalog]: { plugins: [] },
    "plugins/example/settings.json": {}
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("expected a relative local plugin path");
});

const snapshot = (pluginVersion: string, text: string) => ({
  [claudeCatalog]: {
    plugins: [
      { ...release, version: pluginVersion, source: "./plugins/example" }
    ],
    version: release.version
  },
  [codexCatalog]: { plugins: [] },
  "plugins/example/settings.json": { text }
});

test.each([
  ["2026.11.27-9", "2026.11.27-9", "updated", 1],
  ["2026.11.27-8", "2026.11.27-9", "updated", 1],
  ["2026.11.27-10", "2026.11.27-9", "updated", 0],
  ["2026.11.28-1", "2026.11.27-9", "updated", 0],
  ["2026.11.27-9", "2026.11.27-9", "original", 0],
  ["2026.11.10-1", "2026.11.9-9", "updated", 0],
  ["2026.10.1-1", "2026.9.30-1", "updated", 0],
  ["2026.9.30-1", "2026.10.1-1", "updated", 1],
  ["2026.11.10-1", "2026.11.09-9", "updated", 0]
] as const)(
  "compares release %s with base %s and content %s",
  async (version, previous, content, expected) => {
    const result = await runCheck(
      { ...snapshot(version, content), "unrelated.json": {} },
      snapshot(previous, "original")
    );
    expect(result.status, result.stderr).toBe(expected);
    if (expected !== 0) {
      expect(result.stderr).toContain(
        `advance plugins/example beyond ${previous}`
      );
    }
  }
);

test("compares long daily sequences numerically", async () => {
  const result = await runCheck(
    snapshot(`2026.11.27-1${"0".repeat(254)}`, "updated"),
    snapshot(`2026.11.27-${"9".repeat(254)}`, "original")
  );
  expect(result.status, result.stderr).toBe(0);
});
