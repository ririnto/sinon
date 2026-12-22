import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  mkdir,
  mkdtempDisposable,
  readFile,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";
import { parse } from "yaml";

import { arrayValue, stringValue, valueAt } from "./structured-value.ts";

const harness = path.resolve(import.meta.dirname, "..");
const valid = '#!/usr/bin/env sh\nif true; then\n  printf "%s\\n" "$1"\nfi\n';

test.skipIf(process.env.HARNESS_SHELL_PROFILE_TEST !== "1")(
  "checks and fixes tracked scripts through the shell profile, hooks, and CI",
  async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-shell-profile-")
    );
    const cwd = temporary.path;
    const run = (command: string, args: readonly string[]) => {
      const result = spawnSync(command, args, {
        cwd,
        encoding: "utf-8",
        timeout: 90_000
      });
      expect(result.error).toBeUndefined();
      return { output: result.stdout + result.stderr, status: result.status };
    };
    const configure = () =>
      run(process.execPath, [
        path.join(harness, "scripts/configure.ts"),
        "--target",
        cwd,
        "--profile",
        "shell",
        "--eligibility",
        "eligible"
      ]);
    expect(run("git", ["init"]).status).toBe(0);
    const tracked = [
      "-leading.sh",
      "line\nbreak.sh",
      "tracked script.sh",
      "star*.sh"
    ];
    await Promise.all(
      tracked.map(async (name) => {
        await writeFile(path.join(cwd, name), valid);
      })
    );
    await writeFile(
      path.join(cwd, "bash.sh"),
      "#!/usr/bin/env bash\nitems=(one two)\n"
    );
    await writeFile(
      path.join(cwd, "untracked.sh"),
      "not valid shell syntax (\n"
    );
    expect(run("git", ["add", "--", ...tracked, "bash.sh"]).status).toBe(0);
    expect(configure().status).toBe(0);
    const install = run("pnpm", [
      "install",
      "--no-frozen-lockfile",
      "--prefer-offline"
    ]);
    expect(install.status, install.output).toBe(0);
    const module = run("go", ["mod", "init", "example.invalid/shell-profile"]);
    expect(module.status, module.output).toBe(0);
    await writeFile(path.join(cwd, "go.work"), "go 1.26.0\n\nuse ./unused\n");
    const tools = run("pnpm", ["shell:tools"]);
    expect(tools.status, tools.output).toBe(0);
    const github: unknown = parse(
      await readFile(path.join(harness, "ci/github/shell.yaml"), "utf-8")
    );
    const gitlab: unknown = parse(
      await readFile(
        path.join(harness, "ci/gitlab/shell.gitlab-ci.yaml"),
        "utf-8"
      )
    );
    const githubCommands = arrayValue(valueAt(github, "jobs", "shell", "steps"))
      .map((step) => valueAt(step, "run"))
      .filter((command) => command !== undefined)
      .map(stringValue);
    const gitlabCommands = arrayValue(
      valueAt(gitlab, "shell-format", "script")
    ).map(stringValue);
    const gates = [
      () => run("pnpm", ["check:shfmt"]),
      () => run("git", ["hook", "run", "pre-commit"]),
      () => run("git", ["hook", "run", "pre-push"]),
      () => run("sh", ["-e", "-c", githubCommands.join("\n")]),
      () => run("sh", ["-e", "-c", gitlabCommands.join("\n")])
    ];
    for (const gate of gates) {
      const result = gate();
      expect(result.status, result.output).toBe(0);
    }
    const allowed = [
      "#!/usr/bin/env bash",
      "items=(one two)",
      "cat </dev/null",
      "cat <>/dev/null",
      "run 0>/dev/null",
      "exec 3>/dev/null",
      "run 2>&1",
      "run >task.log 2>&1",
      "echo 'curl -o /dev/null > /dev/null'",
      'curl -o /dev/null "$url"',
      'curl -fsSo/dev/null "$url"',
      'curl --output "/dev/null" "$url"',
      'curl --output=/dev/null "$url"',
      'curl --out-null "$url"',
      'curl --output-dir "--out-null" -o body.txt "$url"',
      "cat <<'TEXT'",
      "run >/dev/null",
      "TEXT"
    ];
    const discarded = [
      "run >/dev/null",
      'run 2>>"/dev"/null',
      "run &>/dev/null",
      "run >/dev/null 2>&1",
      "run 1<>/dev/null",
      "run 2<>/dev/null",
      "run 01<>/dev/null",
      "run 02<>/dev/null",
      'curl -fsSo/dev/null "$url" 2>/dev/null'
    ];
    const script = path.join(cwd, "bash.sh");
    await writeFile(script, [...allowed, ""].join("\n"));
    const controls = run("pnpm", ["check:shfmt"]);
    expect(controls.status, controls.output).toBe(0);
    const source = [...allowed, ...discarded, ""].join("\n");
    await writeFile(script, source);
    for (const gate of gates) {
      const result = gate();
      expect(result.status, result.output).toBeGreaterThan(0);
      for (const index of discarded.keys()) {
        expect(result.output).toContain(
          `bash.sh:${allowed.length + index + 1}:`
        );
      }
    }
    expect(await readFile(script, "utf-8")).toBe(source);
    await writeFile(script, [...allowed, ""].join("\n"));
    const malformedPath = path.join(cwd, "-leading.sh");
    const malformed = valid.replace("\nfi\n", "\n");
    await writeFile(malformedPath, malformed);
    for (const gate of gates) {
      const result = gate();
      expect(result.status, result.output).toBeGreaterThan(0);
      expect(readFileSync(malformedPath, "utf-8")).toBe(malformed);
    }
    const wrappers = [
      "deps/vendor/helper.sh",
      "generated/wrapper.sh",
      "external/copy.sh",
      "external/output.sh"
    ];
    await writeFile(
      path.join(cwd, ".gitattributes"),
      "external/copy.sh linguist-vendored\nexternal/output.sh linguist-generated=true\n"
    );
    const wrapper = "#!/bin/sh\nrun  > /dev/null\n";
    await Promise.all(
      wrappers.map(async (name) => {
        await mkdir(path.join(cwd, path.dirname(name)), { recursive: true });
        await writeFile(path.join(cwd, name), wrapper);
      })
    );
    expect(run("git", ["add", "--", ...wrappers]).status).toBe(0);
    const unformatted = valid.replace("  printf", "\tprintf");
    await Promise.all(
      tracked.map(async (name) => {
        await writeFile(path.join(cwd, name), unformatted);
      })
    );
    for (const gate of gates) {
      const result = gate();
      expect(result.status, result.output).toBeGreaterThan(0);
      expect(
        tracked.map((name) => readFileSync(path.join(cwd, name), "utf-8"))
      ).toEqual(tracked.map(() => unformatted));
    }
    const fix = run("pnpm", ["fix:shfmt"]);
    expect(fix.status, fix.output).toBe(0);
    expect(
      await Promise.all(
        tracked.map(
          async (name) => await readFile(path.join(cwd, name), "utf-8")
        )
      )
    ).toEqual(tracked.map(() => valid));
    for (const gate of gates) {
      const result = gate();
      expect(result.status, result.output).toBe(0);
    }
    expect(
      await Promise.all(
        wrappers.map(
          async (name) => await readFile(path.join(cwd, name), "utf-8")
        )
      )
    ).toEqual(wrappers.map(() => wrapper));
    const editorConfig = path.join(cwd, ".editorconfig");
    await writeFile(
      editorConfig,
      `${await readFile(editorConfig, "utf-8")}\n[library.sh]\nlanguage_dialect = mksh\n`
    );
    await writeFile(path.join(cwd, "library.sh"), "coprocess |&\n");
    expect(run("git", ["add", "library.sh"]).status).toBe(0);
    const configured = run("pnpm", ["check:shfmt"]);
    expect(configured.status, configured.output).toBe(0);
    const targetSettings = "root = true\n\n[*.sh]\nindent_style = tab\n";
    await writeFile(editorConfig, targetSettings);
    const taskfile = path.join(cwd, "Taskfile.yaml");
    const targetTasks = `${await readFile(taskfile, "utf-8")}\n  consumer-task:\n    cmd: echo consumer\n`;
    await writeFile(taskfile, targetTasks);
    expect(configure().status).toBe(0);
    expect(await readFile(editorConfig, "utf-8")).toBe(targetSettings);
    expect(await readFile(taskfile, "utf-8")).toBe(targetTasks);
  },
  120_000
);
