import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtempDisposable,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { lint } from "markdownlint/sync";
import { describe, expect, onTestFinished, test } from "vitest";
import { parseDocument } from "yaml";

import { configureBaseline } from "../scripts/configure.js";
import type { BaselineProfile } from "../scripts/configure.js";
import { createCommandFixture, fixtureEnvironment } from "./fixture-command.ts";
import { valueAt, objectValue } from "./structured-value.ts";

const repositoryRoot = path.resolve(import.meta.dirname, "../../..");
const profiles: BaselineProfile[] = [
  "gradle",
  "kotlin",
  "maven",
  "go",
  "rust",
  "uv",
  "shell",
  "node",
  "frontend",
  "react"
];

const targetDirectory = async (): Promise<string> => {
  const temporary = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-baseline-")
  );
  onTestFinished(async () => {
    await temporary.remove();
  });
  return temporary.path;
};

describe("fresh-root baseline", () => {
  test.each(["node", "vite-react", "vue", "react-native", "next"] as const)(
    "formats the %s TypeScript profile and retains it on repetition",
    async (selected) => {
      const directory = await targetDirectory();
      await configureBaseline(directory, "frontend", "eligible", selected);
      await symlink(
        path.join(repositoryRoot, "node_modules"),
        path.join(directory, "node_modules"),
        "dir"
      );
      const result = spawnSync(
        path.join(repositoryRoot, "node_modules/.bin/ultracite"),
        ["check", "tsconfig.json"],
        { cwd: directory, encoding: "utf-8", timeout: 15_000 }
      );
      expect(result.error).toBeUndefined();
      expect(result.status, result.stdout + result.stderr).toBe(0);
      const second = await configureBaseline(
        directory,
        "frontend",
        "eligible",
        selected
      );
      expect(second.created).toEqual([]);
    }
  );

  test.each(["node", "frontend", "react"] as const)(
    "%s includes hidden JavaScript sources without adding project files",
    async (profile) => {
      const root = await targetDirectory();
      await symlink(
        path.join(repositoryRoot, "node_modules"),
        path.join(root, "node_modules"),
        "dir"
      );
      const directory = path.join(root, "project");
      await mkdir(directory);
      await configureBaseline(directory, profile, "eligible");
      const sourceDirectory = path.join(directory, ".config");
      await mkdir(sourceDirectory);
      const source = path.join(sourceDirectory, "workspace-settings.js");
      await writeFile(source, "export const enabled = true;\n");
      const before = await readdir(directory, { recursive: true });
      const result = spawnSync(
        path.join(repositoryRoot, "node_modules/.bin/tsc"),
        ["--project", ".", "--noCheck", "--listFiles"],
        { cwd: directory, encoding: "utf-8", timeout: 15_000 }
      );
      expect(result.error).toBeUndefined();
      expect(result.status, result.stdout + result.stderr).toBe(0);
      expect(result.stdout).toContain(source);
      const after = await readdir(directory, { recursive: true });
      expect(after.toSorted()).toEqual(before.toSorted());
    }
  );

  test("rejects a conflicting TypeScript configuration before writing", async () => {
    const directory = await targetDirectory();
    const configuration = "{}\n";
    await writeFile(path.join(directory, "tsconfig.json"), configuration);
    await expect(
      configureBaseline(directory, "node", "eligible", "node")
    ).rejects.toThrow();
    expect(await readdir(directory)).toEqual(["tsconfig.json"]);
    expect(await readFile(path.join(directory, "tsconfig.json"), "utf-8")).toBe(
      configuration
    );
  });

  test.each(profiles)(
    "%s materializes the shared gate and retains it on repetition",
    async (profile) => {
      const directory = await targetDirectory();
      const first = await configureBaseline(directory, profile, "eligible");
      expect(first.status).toBe("configured");
      const workspace = parseDocument(
        await readFile(path.join(directory, "pnpm-workspace.yaml"), "utf-8"),
        { uniqueKeys: true }
      );
      expect(workspace.errors).toEqual([]);
      const configuration: unknown = JSON.parse(
        await readFile(
          path.join(directory, ".markdownlint-cli2.jsonc"),
          "utf-8"
        )
      );
      for (const [text, expected] of [
        ["# Sample\n\n| A | Longer |\n| --- | --- |\n| 1 | 2 |\n", []],
        [
          "# Sample\n\n| A   | Longer |\n| --- | ------ |\n| 1   | 2      |\n",
          ["MD060", "MD060", "MD060"]
        ]
      ] as const) {
        expect(
          lint({
            config: objectValue(valueAt(configuration, "config")),
            strings: { sample: text }
          }).sample.map(({ ruleNames }) => ruleNames[0])
        ).toEqual(expected);
      }
      if (profile === "rust") {
        expect(await readdir(directory)).not.toContain("Cargo.toml");
      }
      if (profile === "go") {
        expect(await readdir(directory)).not.toContain("tools");
      }
      if (profile === "frontend" || profile === "react") {
        expect(
          spawnSync("git", ["init", "--quiet"], {
            cwd: directory,
            env: fixtureEnvironment()
          }).status
        ).toBe(0);
        const ignored = spawnSync(
          "git",
          ["check-ignore", "--no-index", "storybook-static/iframe.html"],
          { cwd: directory, env: fixtureEnvironment() }
        );
        expect(ignored.status).toBe(0);
        const scripts = spawnSync("pnpm", ["check:typescript-scripts"], {
          cwd: directory,
          env: fixtureEnvironment()
        });
        expect(scripts.status, scripts.stderr.toString()).toBe(0);
      }
      const second = await configureBaseline(directory, profile, "eligible");
      expect(second.created).toEqual([]);
      expect(second.kept.toSorted()).toEqual(first.created.toSorted());
    }
  );

  test.each(["archived", "inactive", "configuration-only"] as const)(
    "%s leaves the repository unchanged",
    async (eligibility) => {
      const directory = await targetDirectory();
      await writeFile(path.join(directory, "config.yaml"), "enabled: true\n");
      expect(await configureBaseline(directory, "node", eligibility)).toEqual({
        created: [],
        kept: [],
        status: "skipped"
      });
      const result = spawnSync(process.execPath, [
        path.join(repositoryRoot, "plugins/harness/scripts/configure.ts"),
        "--target",
        directory,
        "--profile",
        "node",
        "--eligibility",
        eligibility
      ]);
      expect(result.status).toBe(0);
      expect(valueAt(JSON.parse(result.stdout.toString()), "status")).toBe(
        "skipped"
      );
      expect(await readdir(directory)).toEqual(["config.yaml"]);
      expect(await readFile(path.join(directory, "config.yaml"), "utf-8")).toBe(
        "enabled: true\n"
      );
    }
  );

  test.each(["gradle", "rust"] as const)(
    "a conflicting %s package blocks all writes",
    async (profile) => {
      const directory = await targetDirectory();
      await writeFile(
        path.join(directory, "package.json"),
        '{"name":"existing-owner"}\n'
      );
      await expect(
        configureBaseline(directory, profile, "eligible")
      ).rejects.toThrow("Conflict at package.json");
      expect(await readdir(directory)).toEqual(["package.json"]);
      expect(
        await readFile(path.join(directory, "package.json"), "utf-8")
      ).toBe('{"name":"existing-owner"}\n');
    }
  );

  test("a symlink ancestor blocks all writes", async () => {
    const directory = await targetDirectory();
    const outside = await targetDirectory();
    await symlink(outside, path.join(directory, ".husky"), "dir");
    await expect(
      configureBaseline(directory, "node", "eligible")
    ).rejects.toThrow("Unsafe destination ancestor");
    expect(await readdir(directory)).toEqual([".husky"]);
    expect(await readdir(outside)).toEqual([]);
  });

  test("a conflicting Python documentation configuration blocks all writes", async () => {
    const directory = await targetDirectory();
    await mkdir(path.join(directory, "docs"));
    await writeFile(
      path.join(directory, "docs/conf.py"),
      "project = 'Existing'\n"
    );
    await expect(
      configureBaseline(directory, "uv", "eligible")
    ).rejects.toThrow("Conflict at docs/conf.py");
    expect(await readdir(directory)).toEqual(["docs"]);
  });

  test("an existing Gradle version catalog retains its own versions", async () => {
    const directory = await targetDirectory();
    await mkdir(path.join(directory, "gradle"));
    const catalog = '[versions]\nkotlin = "target-owned"\n';
    await writeFile(path.join(directory, "gradle/libs.versions.toml"), catalog);
    const result = await configureBaseline(directory, "kotlin", "eligible");
    expect(result.kept).toEqual(["gradle/libs.versions.toml"]);
    expect(
      await readFile(path.join(directory, "gradle/libs.versions.toml"), "utf-8")
    ).toBe(catalog);
  });

  test.each([
    ["rustfmt.toml", "rustfmt.toml", "max_width = 88\n"],
    [".rustfmt.toml", "rustfmt.toml", "max_width = 88\n"],
    ["clippy.toml", "clippy.toml", "cognitive-complexity-threshold = 15\n"],
    [".clippy.toml", "clippy.toml", "cognitive-complexity-threshold = 15\n"],
    [
      "rust-toolchain.toml",
      "rust-toolchain.toml",
      '[toolchain]\nchannel = "1.85.0"\n'
    ],
    ["rust-toolchain", "rust-toolchain.toml", "1.85.0\n"],
    [".editorconfig", ".editorconfig", "root = true\n[*.rs]\nindent_size = 2\n"]
  ])(
    "Rust retains target-owned %s without creating a competing file",
    async (relative, canonical, content) => {
      const directory = await targetDirectory();
      const cargo =
        '[package]\nname = "existing-crate"\nversion = "0.1.0"\nedition = "2021"\nrust-version = "1.85"\n';
      await writeFile(path.join(directory, "Cargo.toml"), cargo);
      await writeFile(path.join(directory, relative), content);
      const first = await configureBaseline(directory, "rust", "eligible");
      expect(first.kept).toContain(relative);
      expect(first.created).not.toContain(canonical);
      expect(await readFile(path.join(directory, relative), "utf-8")).toBe(
        content
      );
      expect(await readFile(path.join(directory, "Cargo.toml"), "utf-8")).toBe(
        cargo
      );
      if (relative !== canonical) {
        expect(await readdir(directory)).not.toContain(canonical);
      }
      const second = await configureBaseline(directory, "rust", "eligible");
      expect(second.created).toEqual([]);
      expect(second.kept).toContain(relative);
      expect(await readFile(path.join(directory, relative), "utf-8")).toBe(
        content
      );
    }
  );

  test("Rust retains both existing formatter filenames", async () => {
    const directory = await targetDirectory();
    await writeFile(path.join(directory, "rustfmt.toml"), "max_width = 88\n");
    await writeFile(path.join(directory, ".rustfmt.toml"), "max_width = 92\n");
    const result = await configureBaseline(directory, "rust", "eligible");
    expect(result.kept.toSorted()).toEqual([".rustfmt.toml", "rustfmt.toml"]);
    expect(await readFile(path.join(directory, "rustfmt.toml"), "utf-8")).toBe(
      "max_width = 88\n"
    );
    expect(await readFile(path.join(directory, ".rustfmt.toml"), "utf-8")).toBe(
      "max_width = 92\n"
    );
  });

  test.each([
    ".editorconfig",
    "rustfmt.toml",
    ".rustfmt.toml",
    "clippy.toml",
    ".clippy.toml",
    "rust-toolchain.toml",
    "rust-toolchain"
  ])("an unsafe Rust destination %s blocks all writes", async (relative) => {
    const directory = await targetDirectory();
    const outside = await targetDirectory();
    await writeFile(path.join(outside, "config"), "target-owned\n");
    await symlink(path.join(outside, "config"), path.join(directory, relative));
    await expect(
      configureBaseline(directory, "rust", "eligible")
    ).rejects.toThrow(`Unsafe destination ${relative}`);
    expect(await readdir(directory)).toEqual([relative]);
    expect(await readFile(path.join(outside, "config"), "utf-8")).toBe(
      "target-owned\n"
    );
    await rm(path.join(directory, relative));
    await mkdir(path.join(directory, relative));
    await expect(
      configureBaseline(directory, "rust", "eligible")
    ).rejects.toThrow(`Unsafe destination ${relative}`);
    expect(await readdir(directory)).toEqual([relative]);
    expect(await readdir(path.join(directory, relative))).toEqual([]);
  });

  test("the native Node CLI validates choices and configures the selected profile", async () => {
    const directory = await targetDirectory();
    const script = path.join(
      repositoryRoot,
      "plugins/harness/scripts/configure.ts"
    );
    expect(spawnSync(process.execPath, [script, "--help"]).status).toBe(0);
    const alias = path.join(directory, "plugin-alias");
    await symlink(path.dirname(script), alias, "dir");
    const aliasHelp = spawnSync(process.execPath, [
      path.join(alias, "configure.ts"),
      "--help"
    ]);
    expect(aliasHelp.status).toBe(0);
    expect(aliasHelp.stdout.toString()).toContain("--profile");
    await rm(alias);
    const invalid = spawnSync(process.execPath, [
      script,
      "--target",
      directory,
      "--profile",
      "unsupported",
      "--eligibility",
      "eligible"
    ]);
    expect(invalid.status).toBe(1);
    expect(await readdir(directory)).toEqual([]);
    const moduleFile = path.join(directory, "go.mod");
    const module = "module example.com/target\n\ngo 1.27.0\n";
    await writeFile(moduleFile, module);
    const result = spawnSync(process.execPath, [
      script,
      "--target",
      directory,
      "--profile",
      "go",
      "--eligibility",
      "eligible"
    ]);
    expect(result.status).toBe(0);
    expect(valueAt(JSON.parse(result.stdout.toString()), "status")).toBe(
      "configured"
    );
    expect(await readFile(moduleFile, "utf-8")).toBe(module);
  });

  test("the frontend design gate rejects an invalid color token", async () => {
    const directory = await targetDirectory();
    await configureBaseline(directory, "frontend", "eligible");
    const binary = path.join(repositoryRoot, "node_modules/.bin/designmd");
    const valid = spawnSync(binary, ["lint", "DESIGN.md"], { cwd: directory });
    expect(valid.status).toBe(0);
    expect(
      valueAt(JSON.parse(valid.stdout.toString()), "summary", "errors")
    ).toBe(0);
    await writeFile(
      path.join(directory, "DESIGN.md"),
      "---\nname: Project\ncolors:\n  primary: invalid-color\n---\n"
    );
    const invalid = spawnSync(binary, ["lint", "DESIGN.md"], {
      cwd: directory
    });
    expect(invalid.status).toBe(1);
    expect(
      valueAt(JSON.parse(invalid.stdout.toString()), "summary", "errors")
    ).toBeGreaterThan(0);
  });

  test.concurrent.for([
    ["git", undefined],
    ["pnpm", "node"]
  ] as const)(
    "Node %s checks run Ultracite and reject a source violation",
    { timeout: 60_000 },
    async ([entrypoint, typescriptProfile], { expect: check, signal }) => {
      await using fixture = await createCommandFixture("sinon-baseline-");
      const { directory } = fixture;
      const options = {
        cwd: directory,
        signal,
        env: {
          ...fixtureEnvironment(),
          PATH: `${path.join(repositoryRoot, "node_modules/.bin")}${path.delimiter}${process.env.PATH}`
        }
      };
      const identity = [
        "-c",
        "user.name=Node Fixture",
        "-c",
        "user.email=fixture@example.invalid"
      ];
      const git = (...args: string[]) =>
        spawnSync("git", [...identity, ...args], options);
      check(git("init", "--initial-branch=main").status).toBe(0);
      await writeFile(
        path.join(directory, "README.md"),
        "# Target\n\nReady.\n"
      );
      check(git("add", ".").status).toBe(0);
      check(git("commit", "-m", "Initial fixture").status).toBe(0);
      const remote = path.join(directory, "remote.git");
      check(git("init", "--bare", remote).status).toBe(0);
      check(git("remote", "add", "origin", remote).status).toBe(0);
      await configureBaseline(directory, "node", "eligible", typescriptProfile);
      await symlink(
        path.join(repositoryRoot, "node_modules"),
        path.join(directory, "node_modules"),
        "dir"
      );
      const preparation = await fixture.run("pnpm", ["prepare"], options);
      check(preparation.status).toBe(0);
      if (typescriptProfile === "node") {
        const rules = await fixture.run("pnpm", ["check:test"], options);
        check(rules.status, rules.stderr.toString()).toBe(0);
        await writeFile(
          path.join(directory, "errors.ts"),
          "export const valid = Error.isError(null);\n"
        );
        const types = await fixture.run("pnpm", ["check:typecheck"], options);
        check(
          types.status,
          types.stdout.toString() + types.stderr.toString()
        ).toBe(0);
        check(await readdir(directory)).not.toContain("dist");
        const invalid = path.join(directory, "invalid.ts");
        await writeFile(invalid, 'export const count: number = "invalid";\n');
        const failure = await fixture.run("pnpm", ["check:typecheck"], options);
        check(failure.status).not.toBe(0);
        check(failure.stdout.toString() + failure.stderr.toString()).toContain(
          "TS2322"
        );
        check(await readdir(directory)).not.toContain("dist");
        await rm(invalid);
        const build = await fixture.run("pnpm", ["exec", "tsc"], options);
        check(
          build.status,
          build.stdout.toString() + build.stderr.toString()
        ).toBe(0);
        const load = await fixture.run(
          process.execPath,
          [
            "--input-type=module",
            "--eval",
            'await import("./dist/rules/table-separators.js")'
          ],
          options
        );
        check(load.status, load.stderr.toString()).toBe(0);
      }
      await writeFile(
        path.join(directory, "good.ts"),
        "export interface Status {\n  ready: boolean;\n}\n\nexport class StatusProvider {\n  readonly status: Status = { ready: true };\n}\n"
      );
      check(git("add", ".").status).toBe(0);
      check(git("ls-files", "--", ".husky/_").stdout.toString()).toBe("");
      const args =
        entrypoint === "pnpm"
          ? ["check"]
          : [...identity, "commit", "-m", "Configure Node baseline"];
      const push = [...identity, "push", "origin", "main"];
      const result = await fixture.run(entrypoint, args, options);
      check(
        result.status,
        result.stderr.toString() + result.stdout.toString()
      ).toBe(0);
      if (entrypoint === "git") {
        const pushed = await fixture.run("git", push, options);
        check(pushed.status, pushed.stderr.toString()).toBe(0);
      } else {
        check(await readdir(path.join(directory, "dist"))).not.toContain(
          "good.js"
        );
      }
      await writeFile(
        path.join(directory, "bad.ts"),
        "// Bad \u2014 prose\n/** Incorrect delimiters. */\nexport const invalidDocumentation = (): boolean => true;\n"
      );
      check(git("add", "bad.ts").status).toBe(0);
      const rejected = [await fixture.run(entrypoint, args, options)];
      if (entrypoint === "git") {
        rejected.push(await fixture.run("git", push, options));
      }
      for (const failure of rejected) {
        const output = failure.stderr.toString() + failure.stdout.toString();
        check(failure.status, output).toBe(1);
        check(output).toContain("tsdoc(multiline-export-tsdoc)");
      }
      check(git("log", "-1", "--format=%s").stdout.toString().trim()).toBe(
        entrypoint === "pnpm" ? "Initial fixture" : "Configure Node baseline"
      );
    }
  );
});

test("a non-ASCII target directory falls back to a valid package name", async () => {
  await using temporary = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-package-name-")
  );
  const directory = temporary.path;
  const target = path.join(directory, "\uD504\uB85C\uC81D\uD2B8");
  await mkdir(target);
  const result = await configureBaseline(target, "node", "eligible");
  expect(result.status).toBe("configured");
  const manifest: unknown = JSON.parse(
    await readFile(path.join(target, "package.json"), "utf-8")
  );
  expect(manifest).toMatchObject({ name: "project" });
});
