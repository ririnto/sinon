import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, onTestFinished, test } from "vitest";
import { parse } from "yaml";

import { arrayValue, stringValue, valueAt } from "./structured-value.ts";

const harness = path.resolve(import.meta.dirname, "..");
const valid = '#!/usr/bin/env sh\nif true; then\n  printf "%s\\n" "$1"\nfi\n';

test.skipIf(process.env.HARNESS_SHELL_PROFILE_TEST !== "1")(
  "checks and fixes tracked scripts through the shell profile, hooks, and CI",
  async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), "sinon-shell-profile-"));
    onTestFinished(async () => {
      await rm(cwd, { force: true, recursive: true });
    });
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
    expect(githubCommands).toHaveLength(1);
    expect(gitlabCommands).toHaveLength(1);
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
    await writeFile(
      path.join(cwd, "-leading.sh"),
      valid.replace("\nfi\n", "\n")
    );
    for (const gate of gates) {
      const result = gate();
      expect(result.status).toBeGreaterThan(0);
      expect(result.output).toContain("must end with `fi`");
    }
    await Promise.all(
      tracked.map(async (name) => {
        await writeFile(
          path.join(cwd, name),
          valid.replace("  printf", "\tprintf")
        );
      })
    );
    for (const gate of gates) {
      const result = gate();
      expect(result.status).toBeGreaterThan(0);
      expect(result.output).toContain("+  printf");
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
    const editorConfig = path.join(cwd, ".editorconfig");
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
