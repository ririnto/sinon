import { spawnSync } from "node:child_process";
import {
  copyFile,
  cp,
  mkdir,
  mkdtempDisposable,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { lint } from "markdownlint/sync";
import { describe, expect, test } from "vitest";
import { parseDocument } from "yaml";

import rootManifest from "../../../../package.json" with { type: "json" };
import { configureBaseline } from "../../scripts/configure.js";
import {
  createCommandFixture,
  fixtureEnvironment,
  waitForFixtureTasks
} from "../../tests/fixture-command.ts";
import {
  readUltraciteResult,
  runUltracite
} from "../../tests/ultracite-fixture.js";
import tsconfig from "./tsconfig.fragment.json" with { type: "json" };

const profileDirectory = import.meta.dirname;
const resolvePackage = createRequire(import.meta.url).resolve;
const tscBin = path.join(
  path.dirname(resolvePackage("typescript/package.json")),
  "bin/tsc"
);
const markdownlintBin = path.join(
  path.dirname(resolvePackage("markdownlint-cli2")),
  "markdownlint-cli2-bin.mjs"
);
const nodeModulesDirectory = path.resolve(
  profileDirectory,
  "../../../../node_modules"
);
const emDash = "\u2014";
const packageStyleFixture = [
  'import { describe, expect, test } from "vitest";',
  "",
  'describe("suite", () => {',
  '  test("first", () => {',
  "    expect(1).toBe(1);",
  "  });",
  '  test.concurrent.for([2])("second", () => {',
  "    expect(2).toBe(2);",
  "  });",
  "});",
  "",
  "function withBlankLine() {",
  "  const value = 1;",
  "",
  "  return value;",
  "}",
  "",
  "function withComment() {",
  `  // Explain the return value ${emDash} across ranges`,
  `  const glyph = "${emDash}";`,
  "  return withBlankLine() + glyph.length;",
  "}",
  "",
  "withComment();"
].join("\n");

const preparePackageRoot = async (directory: string): Promise<void> => {
  await configureBaseline(directory, "node", "eligible");
  await symlink(
    nodeModulesDirectory,
    path.join(directory, "node_modules"),
    "dir"
  );
};

/**
 * Runs a package script in a materialized fixture as a directly invoked pnpm.
 */
const runPackageScript = (
  directory: string,
  script: string,
  ...args: string[]
) =>
  spawnSync("pnpm", ["run", script, ...args], {
    cwd: directory,
    env: {
      ...fixtureEnvironment(),
      PATH: `${path.join(nodeModulesDirectory, ".bin")}${path.delimiter}${process.env.PATH}`
    },
    timeout: 60_000
  });

const trackedMarkdownFiles = (
  directory: string,
  pathspecs: readonly string[]
): string[] => {
  const tracked = spawnSync("git", ["ls-files", "--", ...pathspecs], {
    cwd: directory,
    encoding: "utf-8",
    timeout: 15_000
  });
  if (tracked.status !== 0 || tracked.stdout === null) {
    throw new Error(
      `git ls-files failed in ${directory} with status ${tracked.status}: ${tracked.stderr}`
    );
  }
  return tracked.stdout
    .split("\n")
    .filter((file) => file.endsWith(".md"))
    .map((file) => path.join(directory, file));
};

test.concurrent.for(
  ["../../../..", ".", "../native"].flatMap((profilePath) =>
    (profilePath === "../../../.."
      ? ["pre-push"]
      : ["pre-commit", "pre-push"]
    ).flatMap((hook) => [0, 7].map((status) => ({ profilePath, hook, status })))
  )
)(
  "$profilePath $hook forwards the command and propagates exit code $status",
  { timeout: 15_000 },
  async ({ profilePath, hook, status }, { expect: check, signal }) => {
    await using fixture = await createCommandFixture("sinon-hook-direction-");
    const { directory } = fixture;
    await mkdir(path.join(directory, ".bin"));
    await writeFile(
      path.join(directory, ".bin/pnpm"),
      '#!/usr/bin/env sh\n# vim: set fileencoding=utf-8 :\nset -e\nprintf \'%s\\n\' "$@" > "$HARNESS_FIXTURE_TRACE"\nexit "$HARNESS_FIXTURE_EXIT"\n',
      { mode: 0o755 }
    );
    const trace = path.join(directory, "trace");
    const result = await fixture.run(
      "sh",
      [path.resolve(profileDirectory, profilePath, ".husky", hook)],
      {
        env: {
          ...process.env,
          HARNESS_FIXTURE_EXIT: String(status),
          HARNESS_FIXTURE_TRACE: trace,
          PATH: `${path.join(directory, ".bin")}${path.delimiter}${process.env.PATH}`
        },
        signal
      }
    );
    check(result.error).toBeUndefined();
    check(
      result.status,
      result.stdout.toString() + result.stderr.toString()
    ).toBe(status);
    const log = await readFile(trace, "utf-8");
    const forwarded = log.trimEnd().split("\n");
    if (profilePath === "../../../..") {
      const [execution, runner, ...arguments_] = forwarded;
      check([execution, runner]).toEqual(["exec", "run-p"]);
      const checks = arguments_.filter(
        (argument) => !argument.startsWith("--")
      );
      check(checks.length).toBeGreaterThan(0);
      check(new Set(checks).size).toBe(checks.length);
      for (const name of checks) {
        check(name).toMatch(/^check:/u);
        check(name).not.toMatch(/^check:(?:test|network)(?::|$)/u);
        check(Object.hasOwn(rootManifest.scripts, name)).toBe(true);
      }
    } else {
      check(forwarded).toEqual([profilePath === "." ? "check" : "hooks:check"]);
    }
  }
);

test.concurrent.for([
  {
    name: "clean staged changes",
    staged: "clean\n",
    workingTree: "clean\n",
    status: 0
  },
  {
    name: "unstaged whitespace",
    staged: "clean\n",
    workingTree: "trailing \n",
    status: 0
  },
  {
    name: "staged whitespace",
    staged: "trailing \n",
    workingTree: "clean\n",
    status: 2
  },
  {
    name: "staged conflict marker",
    staged: "<<<<<<< HEAD\n",
    workingTree: "clean\n",
    status: 2
  }
])(
  "root pre-commit handles $name",
  async ({ staged, workingTree, status }, { expect: check, signal }) => {
    await using fixture = await createCommandFixture("sinon-staged-hook-");
    const options = { env: fixtureEnvironment(), signal };
    const initialized = await fixture.run("git", ["init", "--quiet"], options);
    check(initialized.status, initialized.stderr.toString()).toBe(0);
    const filename = path.join(fixture.directory, "change.txt");
    await writeFile(filename, staged);
    const added = await fixture.run(
      "git",
      ["add", "--", "change.txt"],
      options
    );
    check(added.status, added.stderr.toString()).toBe(0);
    await writeFile(filename, workingTree);
    const result = await fixture.run(
      "sh",
      [path.resolve(profileDirectory, "../../../../.husky/pre-commit")],
      options
    );
    check(result.error).toBeUndefined();
    check(
      result.status,
      result.stdout.toString() + result.stderr.toString()
    ).toBe(status);
  }
);

describe("pnpm profile configuration", () => {
  test("repository scripts type-check ordinary, hidden, JavaScript, and Harness paths", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-root-lint-")
    );
    const { path: directory } = temporary;
    await preparePackageRoot(directory);
    await copyFile(
      path.resolve(profileDirectory, "../../../../oxlint.config.ts"),
      path.join(directory, "oxlint.config.ts")
    );
    const typedDirectory = path.join(directory, "plugins/harness/tooling/pnpm");
    await cp(profileDirectory, typedDirectory, { recursive: true });
    await copyFile(
      path.resolve(profileDirectory, "../../../../.eslintignore"),
      path.join(directory, ".eslintignore")
    );
    await writeFile(
      path.join(directory, "package.json"),
      JSON.stringify({ scripts: rootManifest.scripts, type: "module" })
    );
    await mkdir(path.join(directory, ".github/scripts"), { recursive: true });
    const files = [
      "ordinary.ts",
      "ordinary.mjs",
      ".github/scripts/hidden.ts",
      "plugins/harness/tooling/pnpm/violation.ts"
    ];
    await waitForFixtureTasks(
      files.map(async (filename) => {
        await writeFile(
          path.join(directory, filename),
          "/** Invalid delimiters. */\nexport const undocumented=()=>1;\nvoid Promise.resolve();\nexport async function stale() { return 1; }\nexport async function ready() { await Promise.resolve(); }\n"
        );
      })
    );
    const formatted = runPackageScript(directory, "fix:ultracite");
    expect(
      formatted.status,
      formatted.stderr.toString() + formatted.stdout.toString()
    ).toBe(1);
    expect(
      await readFile(path.join(typedDirectory, "violation.ts"), "utf-8")
    ).toContain("export const undocumented = () => 1;");
    const { diagnostics, status } = readUltraciteResult(
      runPackageScript(directory, "check:ultracite", "--format", "json")
    );
    expect(status).toBe(1);
    for (const rule of [
      "eslint(no-void)",
      "typescript(no-floating-promises)",
      "typescript(require-await)"
    ]) {
      expect(
        diagnostics
          .filter(({ code }) => code === rule)
          .map(({ filename }) => filename),
        rule
      ).toEqual(expect.arrayContaining(files));
    }
    expect(
      diagnostics
        .filter(({ code }) => code === "tsdoc(multiline-export-tsdoc)")
        .map(({ filename }) => filename)
    ).toEqual(["plugins/harness/tooling/pnpm/violation.ts"]);
  }, 60_000);

  test("Ultracite uses the repository formatter inside pnpm sources", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-pnpm-format-")
    );
    const { path: directory } = temporary;
    await preparePackageRoot(directory);
    await copyFile(
      path.resolve(profileDirectory, "../../../../oxfmt.config.ts"),
      path.join(directory, "base.ts")
    );
    await writeFile(
      path.join(directory, "oxfmt.config.ts"),
      'import base from "./base.ts";\nexport default { ...base, singleQuote: true };\n'
    );
    await copyFile(
      path.resolve(profileDirectory, "../../../../oxlint.config.ts"),
      path.join(directory, "oxlint.config.ts")
    );
    const sources = [
      "plugins/harness/tooling/pnpm",
      "plugins/harness/samples/pnpm-workspace"
    ];
    await waitForFixtureTasks(
      sources.map(async (source) => {
        const target = path.join(directory, source);
        await cp(
          path.resolve(profileDirectory, "../../../..", source),
          target,
          {
            filter: (file) => path.basename(file) !== "node_modules",
            recursive: true
          }
        );
        await writeFile(
          path.join(target, "probe.ts"),
          'export const value = "ok";\n'
        );
        await writeFile(path.join(target, "probe.md"), "#   Heading\n");
      })
    );
    const files = sources.flatMap((source) => [
      `${source}/probe.ts`,
      `${source}/probe.md`
    ]);
    const invalid = runPackageScript(directory, "check:ultracite", ...files);
    expect(invalid.status).toBe(1);
    expect(invalid.stdout.toString() + invalid.stderr.toString()).toContain(
      "Format issues"
    );
    const fixed = runPackageScript(directory, "fix:ultracite", ...files);
    expect(
      fixed.status,
      fixed.stdout.toString() + fixed.stderr.toString()
    ).toBe(0);
    await waitForFixtureTasks(
      files.map(async (file) => {
        expect(await readFile(path.join(directory, file), "utf-8")).toBe(
          file.endsWith(".md")
            ? "#   Heading\n"
            : "export const value = 'ok';\n"
        );
      })
    );
    expect(
      runPackageScript(directory, "check:ultracite", ...files).status
    ).toBe(0);
  }, 30_000);

  test("Harness frontmatter parses without overriding body titles", async () => {
    const harnessRoot = path.resolve(profileDirectory, "../..");
    const files = trackedMarkdownFiles(harnessRoot, [
      "README.md",
      "docs",
      "skills"
    ]);
    expect(files.length).toBeGreaterThan(0);
    await Promise.all(
      files.map(async (file) => {
        const text = await readFile(file, "utf-8");
        const frontmatter = /^---\n(?<source>[\s\S]*?)\n---\n/u.exec(text)
          ?.groups?.source;
        if (frontmatter !== undefined) {
          const document = parseDocument(frontmatter, { uniqueKeys: true });
          expect(document.errors, file).toEqual([]);
          expect(document.has("title"), file).toBe(false);
        }
      })
    );
  });

  test("pnpm profile declares the shared box-drawing setting", async () => {
    expect(
      Reflect.apply<
        undefined,
        [string],
        { default: (text: string) => { config: Record<string, unknown> } }
      >(createRequire(import.meta.url), undefined, [
        "markdownlint-cli2/parsers/jsonc"
      ]).default(
        await readFile(
          path.join(profileDirectory, ".markdownlint-cli2.jsonc"),
          "utf-8"
        )
      ).config["docs/no-box-drawing"]
    ).toBe(true);
  });

  test.each([
    path.resolve(profileDirectory, "../../../..", ".markdownlint-cli2.jsonc"),
    path.join(profileDirectory, ".markdownlint-cli2.jsonc")
  ])("Markdownlint title policy in %s", async (configurationPath) => {
    const parseConfiguration: (text: string) => {
      config: NonNullable<Parameters<typeof lint>[0]>["config"];
      gitignore: boolean;
    } = JSON.parse;
    const { config, gitignore } = parseConfiguration(
      await readFile(configurationPath, "utf-8")
    );
    expect(gitignore).toBe(true);
    const cases = [
      {
        rule: undefined,
        text: "---\ntitle: Example\n---\n\n## Section\n\nBody.\n"
      },
      { rule: undefined, text: "# Example\n\nBody.\n" },
      {
        rule: "MD025",
        text: "---\ntitle: Example\n---\n\n# Example\n\nBody.\n"
      },
      { rule: "MD041", text: "Body.\n" }
    ];
    for (const { text, rule } of cases) {
      const errors = lint({ config, strings: { sample: text } }).sample;
      expect(errors.map(({ ruleNames }) => ruleNames[0])).toEqual(
        rule === undefined ? [] : [rule]
      );
    }
  });

  test("Ultracite runs every installed policy together without duplicate diagnostics", async ({
    signal
  }) => {
    await using fixture = await createCommandFixture("sinon-profile-lint-");
    const { directory } = fixture;
    await writeFile(path.join(directory, ".oxlintrc.json"), "{}\n");
    await preparePackageRoot(directory);
    await writeFile(
      path.join(directory, "sample.ts"),
      `${packageStyleFixture}\n/** Invalid delimiters. */\nexport interface Sample { value: string; }\n`
    );
    const { diagnostics, status } = await runUltracite(
      fixture,
      "sample.ts",
      signal,
      "check",
      path.join(directory, "oxlint.config.ts")
    );
    expect(status).toBe(1);
    expect(diagnostics.map(({ code }) => code)).toContain(
      "tsdoc(multiline-export-tsdoc)"
    );
    for (const code of [
      "function-spacing(no-blank-lines-in-functions)",
      "function-comments(no-inline-comments-in-functions)",
      "test-spacing(sibling-test-spacing)"
    ]) {
      expect(
        diagnostics.filter((diagnostic) => diagnostic.code === code)
      ).toMatchObject([{ code, severity: "error" }]);
    }
  }, 30_000);

  test("accepts punctuation inside external identifiers", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-protocol-id-")
    );
    const { path: directory } = temporary;
    await preparePackageRoot(directory);
    const id = path.join(directory, "protocol.ts");
    const source =
      'const recordKey = "station\u2014platform";\nJSON.stringify({ recordKey });\n';
    await writeFile(id, source);
    const result = runPackageScript(
      directory,
      "fix:ultracite",
      path.basename(id)
    );
    expect(
      result.status,
      result.stderr.toString() + result.stdout.toString()
    ).toBe(0);
    expect(await readFile(id, "utf-8")).toBe(source);
  }, 30_000);

  test("Ultracite accepts undocumented APIs and validates supplied comments", async ({
    signal
  }) => {
    await using fixture = await createCommandFixture(
      "sinon-optional-api-comments-"
    );
    const { directory } = fixture;
    await preparePackageRoot(directory);
    expect(
      await configureBaseline(directory, "node", "eligible")
    ).toMatchObject({
      created: [],
      status: "configured"
    });
    const javascript = [
      "export const increment = (value) => Number(value) + 1;",
      "",
      "/**",
      " * Return the normalized input.",
      " */",
      "export const normalize = (value) => String(value).trim();",
      "",
      "/**",
      " * @param {number} value",
      " * @returns {number}",
      " */",
      "export const double = (value) => value * 2;",
      "",
      "/**",
      " * Produce a single value.",
      " */",
      "export const values = function* values() {",
      "  yield 1;",
      "};",
      "",
      "/**",
      " * @typedef {object} Options",
      " */",
      "export const defaults = { value: 1 };",
      "",
      "/**",
      " * @typedef {object} Input",
      " * @property {string} value",
      " */",
      'export const input = { value: "sample" };',
      ""
    ].join("\n");
    const typescript = [
      "// @ts-expect-error",
      "export const mismatch: string = 1;",
      "",
      "export interface Sample {",
      "  value: number;",
      "}",
      "",
      "export class Store {",
      "  readonly value: Sample = { value: 1 };",
      "}",
      ""
    ].join("\n");
    await writeFile(path.join(directory, "valid.mjs"), javascript);
    await writeFile(path.join(directory, "valid.ts"), typescript);
    for (const script of ["check:ultracite", "fix:ultracite"]) {
      const result = runPackageScript(
        directory,
        script,
        "valid.mjs",
        "valid.ts"
      );
      expect(
        result.status,
        result.stdout.toString() + result.stderr.toString()
      ).toBe(0);
    }
    expect(await readFile(path.join(directory, "valid.mjs"), "utf-8")).toBe(
      javascript
    );
    expect(await readFile(path.join(directory, "valid.ts"), "utf-8")).toBe(
      typescript
    );
    await writeFile(
      path.join(directory, "invalid.mjs"),
      "/**\n * @unsupportedTag Invalid tag.\n */\nexport const value = 1;\n"
    );
    await writeFile(
      path.join(directory, "invalid.ts"),
      "/** Invalid delimiters. */\nexport interface Invalid {\n  value: number;\n}\n\n// @ts-expect-error\nexport const unused = 1;\n"
    );
    const { diagnostics, status } = readUltraciteResult(
      runPackageScript(
        directory,
        "check:ultracite",
        "--format",
        "json",
        "invalid.mjs",
        "invalid.ts"
      )
    );
    expect(status).toBe(1);
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "jsdoc(check-tag-names)",
          filename: "invalid.mjs"
        }),
        expect.objectContaining({
          code: "typescript(TS2578)",
          filename: "invalid.ts"
        }),
        expect.objectContaining({
          code: "tsdoc(multiline-export-tsdoc)",
          filename: "invalid.ts"
        })
      ])
    );
    const rootConfig = path.resolve(
      profileDirectory,
      "../../../..",
      "oxlint.config.ts"
    );
    await writeFile(path.join(directory, ".oxlintrc.json"), "{}\n");
    expect(
      await runUltracite(fixture, "valid.mjs", signal, "check", rootConfig)
    ).toMatchObject({ diagnostics: [], status: 0 });
    expect(
      await runUltracite(fixture, "invalid.mjs", signal, "check", rootConfig)
    ).toMatchObject({
      diagnostics: [
        { code: "jsdoc(check-tag-names)", filename: "invalid.mjs" }
      ],
      status: 1
    });
  }, 30_000);

  test("Ultracite composes the base with a framework preset and target rules", async ({
    signal
  }) => {
    await using fixture = await createCommandFixture("sinon-profile-compose-");
    const { directory } = fixture;
    await writeFile(path.join(directory, ".oxlintrc.json"), "{}\n");
    await preparePackageRoot(directory);
    await writeFile(
      path.join(directory, "composed.config.ts"),
      [
        'import { defineConfig } from "oxlint";',
        'import react from "ultracite/oxlint/react";',
        'import base from "./oxlint.config.ts";',
        'export default defineConfig({ ...base, extends: [...(base.extends ?? []), react], rules: { ...base.rules, "eslint/no-console": "error" } });'
      ].join("\n")
    );
    await writeFile(
      path.join(directory, "sample.tsx"),
      '/** Display an image. */\nexport function image() { return <img src="example.png" />; }\nconsole.log(image);\n'
    );
    const { diagnostics, status } = await runUltracite(
      fixture,
      "sample.tsx",
      signal,
      "check",
      path.join(directory, "composed.config.ts")
    );
    expect(status).toBe(1);
    expect(diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "tsdoc(multiline-export-tsdoc)",
        "jsx-a11y(alt-text)",
        "eslint(no-console)"
      ])
    );
  }, 30_000);

  test("materialized scripts discover nested style violations and ignore generated files", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-script-discovery-")
    );
    const { path: directory } = temporary;
    await preparePackageRoot(directory);
    await mkdir(path.join(directory, "src/nested"), { recursive: true });
    await mkdir(path.join(directory, "dist"));
    await writeFile(
      path.join(directory, "src/nested/style-fixture.ts"),
      packageStyleFixture
    );
    await writeFile(
      path.join(directory, "dist/ignored.ts"),
      packageStyleFixture
    );
    await writeFile(
      path.join(directory, "src/client.generated.ts"),
      packageStyleFixture
    );
    const { diagnostics, status } = readUltraciteResult(
      runPackageScript(directory, "check:ultracite", "--format", "json")
    );
    expect(status).toBe(1);
    expect(new Set(diagnostics.map(({ filename }) => filename))).toEqual(
      new Set(["src/nested/style-fixture.ts"])
    );
    expect(diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "function-spacing(no-blank-lines-in-functions)",
        "function-comments(no-inline-comments-in-functions)",
        "test-spacing(sibling-test-spacing)"
      ])
    );
  }, 90_000);

  test("materialized fix script formats source and preserves diagnostic-only input", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-script-fix-")
    );
    const { path: directory } = temporary;
    await preparePackageRoot(directory);
    await mkdir(path.join(directory, "src/nested"), { recursive: true });
    const fixture = path.join(directory, "src/nested/style-fixture.ts");
    await writeFile(
      fixture,
      [
        packageStyleFixture,
        'const formatterValues={firstLongPropertyName:"first value that keeps the object multiline",secondLongPropertyName:"second value that keeps the object multiline",};',
        "Object.keys(formatterValues);"
      ].join("\n")
    );
    await writeFile(
      path.join(directory, "README.md"),
      "# Markdown\n\n*   item\n"
    );
    const result = runPackageScript(directory, "fix:ultracite");
    const output = result.stderr.toString() + result.stdout.toString();
    expect(result.status, output).toBe(1);
    const fixed = await readFile(fixture, "utf-8");
    expect(fixed).toContain(
      [
        "const formatterValues = {",
        '  firstLongPropertyName: "first value that keeps the object multiline",',
        '  secondLongPropertyName: "second value that keeps the object multiline"',
        "};"
      ].join("\n")
    );
    expect(await readFile(path.join(directory, "README.md"), "utf-8")).toBe(
      "# Markdown\n\n*   item\n"
    );
    expect(fixed).toContain(
      "function withBlankLine() {\n  const value = 1;\n\n  return value;"
    );
    expect(fixed).toContain("  // Explain the return value");
    expect(fixed).toContain('  });\n  test.concurrent.for([2])("second"');
  }, 90_000);

  test("Ultracite accepts explicit fallback values and checks missing returns", async ({
    signal
  }) => {
    await using fixture = await createCommandFixture("sinon-returns-");
    const { directory } = fixture;
    await preparePackageRoot(directory);
    await writeFile(path.join(directory, ".oxlintrc.json"), "{}\n");
    await writeFile(
      path.join(directory, "valid.ts"),
      [
        "export const lookup = (found: boolean) => { if (found) { return 1; } return undefined; };",
        "export const subscribe = (listen: boolean, close: () => void) => { if (listen) { return close; } return undefined; };",
        "export const record = (skip: boolean, items: string[]) => { if (skip) { return; } items.push('active'); };"
      ].join("\n")
    );
    await writeFile(
      path.join(directory, "valid.js"),
      "export const lookup = (found = false) => { if (found) { return 1; } return undefined; };\n"
    );
    await writeFile(
      path.join(directory, "declared.ts"),
      "export const lookup = (found: boolean): number => { if (found) { return 1; } };\n"
    );
    await writeFile(
      path.join(directory, "inferred.ts"),
      "export const lookup = (found: boolean) => { if (found) { return 1; } };\n"
    );
    await waitForFixtureTasks(
      [
        path.resolve(profileDirectory, "../../../..", "oxlint.config.ts"),
        path.join(directory, "oxlint.config.ts")
      ].map(async (configuration) => {
        const { diagnostics, status } = await runUltracite(
          fixture,
          ["valid.js", "valid.ts", "declared.ts", "inferred.ts"],
          signal,
          "check",
          configuration
        );
        expect(status).toBe(1);
        expect(
          diagnostics.filter(
            ({ filename }) => filename === "valid.js" || filename === "valid.ts"
          )
        ).toEqual([]);
        expect(diagnostics).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: "typescript(TS2366)",
              filename: "declared.ts"
            }),
            expect.objectContaining({
              code: "typescript(consistent-return)",
              filename: "inferred.ts"
            })
          ])
        );
      })
    );
  }, 30_000);

  test("Ultracite keeps implied-eval diagnostics in root and materialized configs", async ({
    signal
  }) => {
    await using fixture = await createCommandFixture("sinon-implied-eval-");
    const { directory } = fixture;
    await writeFile(path.join(directory, ".oxlintrc.json"), "{}\n");
    await preparePackageRoot(directory);
    await writeFile(
      path.join(directory, "sample.js"),
      'setTimeout("alert(1)", 0);\n'
    );
    await waitForFixtureTasks(
      [
        path.resolve(profileDirectory, "../../../..", "oxlint.config.ts"),
        path.join(directory, "oxlint.config.ts")
      ].map(async (configuration) => {
        const { diagnostics, status } = await runUltracite(
          fixture,
          "sample.js",
          signal,
          "check",
          configuration
        );
        expect(status).toBe(1);
        expect(diagnostics.map(({ code }) => code)).toContain(
          "eslint(no-implied-eval)"
        );
      })
    );
  }, 30_000);

  test("Markdownlint configuration resolves from an installed copy", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-profile-md-")
    );
    const { path: directory } = temporary;
    await preparePackageRoot(directory);
    const schema = await realpath(
      path.join(
        path.dirname(resolvePackage("markdownlint-cli2")),
        "schema/markdownlint-cli2-config-schema.json"
      )
    );
    const parseConfiguration: (text: string) => { $schema: string } =
      JSON.parse;
    await Promise.all(
      [
        path.join(profileDirectory, ".markdownlint-cli2.jsonc"),
        path.join(directory, ".markdownlint-cli2.jsonc")
      ].map(async (configPath) => {
        const configuration = parseConfiguration(
          await readFile(configPath, "utf-8")
        );
        expect(
          await realpath(
            new URL(configuration.$schema, pathToFileURL(configPath))
          )
        ).toBe(schema);
      })
    );
    const installedRules = await readdir(path.join(directory, "rules"));
    expect(installedRules.toSorted()).toEqual([
      "markdown-prose.ts",
      "no-box-drawing.LICENSE",
      "no-box-drawing.test.ts",
      "no-box-drawing.ts",
      "no-em-dash.LICENSE",
      "no-em-dash.test.ts",
      "no-em-dash.ts",
      "no-relative-skill-links.ts",
      "no-sensitive-content.ts",
      "prose-format.LICENSE",
      "prose-format.ts",
      "table-separators.ts"
    ]);
    await mkdir(path.join(directory, "nested"));
    await writeFile(path.join(directory, "nested/.gitignore"), "ignored.md\n");
    await writeFile(
      path.join(directory, "nested/ignored.md"),
      "# First\n\n# Second\n"
    );
    await writeFile(
      path.join(directory, "sample.md"),
      "# Sample\n\nFirst sentence.\nSecond sentence.\n"
    );
    const ignored = spawnSync(process.execPath, [markdownlintBin], {
      cwd: directory,
      timeout: 15_000
    });
    expect(ignored.status).toBe(0);
    await writeFile(
      path.join(directory, "sample.md"),
      "# Sample\n\nFirst sentence. Second sentence.\n\nAvoid \u2014 punctuation and [relative skills](../SKILL.md).\n\n| A |\n| -- |\n| 1 |\n\n\u2500\n"
    );
    const result = spawnSync(process.execPath, [markdownlintBin], {
      cwd: directory,
      timeout: 15_000
    });
    const output = result.stderr.toString() + result.stdout.toString();
    expect(result.status).toBe(1);
    for (const rule of [
      "docs/no-box-drawing",
      "docs/no-em-dash",
      "docs/prose-format",
      "docs/no-relative-skill-links",
      "docs/table-separators"
    ]) {
      expect(output).toContain(rule);
    }
  });

  test("the installed script check rejects unlisted JavaScript scripts", async () => {
    await using fixture = await createCommandFixture("sinon-script-types-");
    const { directory } = fixture;
    await configureBaseline(directory, "node", "eligible");
    const env = fixtureEnvironment();
    const gitInit = await fixture.run("git", ["init", "--quiet"], { env });
    expect(gitInit.status, gitInit.stderr.toString()).toBe(0);
    await writeFile(path.join(directory, "check.ts"), "export {};\n");
    expect(runPackageScript(directory, "check:typescript-scripts").status).toBe(
      0
    );
    await writeFile(path.join(directory, "host adapter.cjs"), "");
    await writeFile(path.join(directory, "new.mjs"), "");
    const staged = await fixture.run("git", ["add", "--", "host adapter.cjs"], {
      env
    });
    expect(staged.status, staged.stderr.toString()).toBe(0);
    const rejected = runPackageScript(directory, "check:typescript-scripts");
    expect(rejected.status).toBe(1);
    expect(rejected.stderr.toString()).toContain('"host adapter.cjs"');
    expect(rejected.stderr.toString()).toContain('"new.mjs"');
    const allowlist = path.join(
      directory,
      "scripts/typescript-script-allowlist.json"
    );
    await writeFile(
      allowlist,
      JSON.stringify({
        "host adapter.cjs": "The host loads CommonJS adapters."
      })
    );
    const remaining = runPackageScript(directory, "check:typescript-scripts");
    expect(remaining.status).toBe(1);
    expect(remaining.stderr.toString()).toContain('"new.mjs"');
    expect(remaining.stderr.toString()).not.toContain('"host adapter.cjs"');
    await rm(path.join(directory, "new.mjs"));
    expect(runPackageScript(directory, "check:typescript-scripts").status).toBe(
      0
    );
    await writeFile(allowlist, JSON.stringify({ "host adapter.cjs": " " }));
    const undocumented = runPackageScript(
      directory,
      "check:typescript-scripts"
    );
    expect(undocumented.status).toBe(1);
    expect(undocumented.stderr.toString()).toContain("nonempty reasons");
  });

  test("tsconfig fragment options compile under the installed TypeScript", async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-profile-ts-")
    );
    const { path: directory } = temporary;
    await writeFile(
      path.join(directory, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          ...tsconfig.compilerOptions,
          allowJs: true,
          module: "esnext",
          noEmit: true,
          strict: true,
          target: "es2022"
        },
        include: ["sample.ts"]
      })
    );
    await writeFile(
      path.join(directory, "sample.ts"),
      "export const ready = true;\n"
    );
    const result = spawnSync(process.execPath, [tscBin, "-p", directory], {
      timeout: 60_000
    });
    expect(result.stdout.toString()).toBe("");
    expect(result.status).toBe(0);
  });
});
