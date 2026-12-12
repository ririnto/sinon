import { spawnSync } from "node:child_process";
import {
  chmod,
  cp,
  mkdtempDisposable,
  readFile,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, test } from "vitest";
import { parseDocument } from "yaml";

import { createCommandFixture, fixtureEnvironment } from "./fixture-command.ts";
import {
  arrayValue,
  objectValue,
  stringValue,
  valueAt
} from "./structured-value.ts";

const repositoryRoot = path.resolve(import.meta.dirname, "../../..");
const pnpmProfile = path.join(import.meta.dirname, "../tooling/pnpm");
const gradleProfile = path.join(import.meta.dirname, "../tooling/gradle");

describe("Java CI entrypoints", () => {
  test.each(
    [
      { profile: "gradle", task: "check", wrapper: "gradlew" },
      { profile: "maven", task: "verify", wrapper: "mvnw" }
    ].flatMap((profile) =>
      ["github", "gitlab"].map((provider) => ({ ...profile, provider }))
    )
  )(
    "$provider $profile needs no JavaScript runtime",
    async ({ profile, provider, task, wrapper }) => {
      const catalog: unknown = parseDocument(
        await readFile(
          path.join(
            import.meta.dirname,
            "../ci",
            provider,
            provider === "github"
              ? `${profile}.yaml`
              : `${profile}.gitlab-ci.yaml`
          ),
          "utf-8"
        )
      ).toJS();
      const commands =
        provider === "gitlab"
          ? arrayValue(valueAt(catalog, `${profile}-java`, "script")).map(
              stringValue
            )
          : arrayValue(
              valueAt(catalog, "jobs", `${profile}-java`, "steps")
            ).flatMap((step) => {
              const run = valueAt(step, "run");
              return typeof run === "string" && run !== "" ? [run] : [];
            });
      expect(commands).toEqual([`./${wrapper} ${task}`]);
      await using fixture = await mkdtempDisposable(
        path.join(tmpdir(), "sinon-java-ci-")
      );
      const directory = fixture.path;
      await writeFile(
        path.join(directory, wrapper),
        "#!/bin/sh\n# vim: set fileencoding=utf-8 :\nset -e\nprintf '%s\\n' \"$*\" > calls\n",
        { mode: 0o755 }
      );
      const options = { cwd: directory, env: { PATH: directory } };
      expect(spawnSync("node", ["--version"], options).error).toMatchObject({
        code: "ENOENT"
      });
      expect(spawnSync("pnpm", ["--version"], options).error).toMatchObject({
        code: "ENOENT"
      });
      const result = spawnSync(
        "/bin/sh",
        ["-e", "-c", commands.join("\n")],
        options
      );
      expect(result.status, result.stderr.toString()).toBe(0);
      expect(await readFile(path.join(directory, "calls"), "utf-8")).toBe(
        `${task}\n`
      );
    }
  );
});

describe("Gradle Node-side script integration", () => {
  test.concurrent.for(
    [
      { hook: "pre-commit", valid: true },
      { hook: "pre-push", valid: true },
      { hook: "pre-commit", valid: false },
      { hook: "pre-push", valid: false }
    ].flatMap((entry) =>
      ["git", "pnpm"].flatMap((entrypoint) =>
        [false, true].map((buildSrc) => ({ ...entry, buildSrc, entrypoint }))
      )
    )
  )(
    "$entrypoint $hook respects the Markdown gate (valid=$valid, buildSrc=$buildSrc)",
    { timeout: 30_000 },
    async (
      { buildSrc, entrypoint, hook, valid },
      { expect: check, signal }
    ) => {
      await using fixture = await createCommandFixture("sinon-gradle-scripts-");
      const { directory } = fixture;
      const manifest: unknown = JSON.parse(
        await readFile(path.join(gradleProfile, "package.json"), "utf-8")
      );
      const scripts = {
        ...objectValue(valueAt(manifest, "scripts")),
        ...(buildSrc
          ? { "check:test:gradle": "./gradlew :check :buildSrc:check" }
          : {})
      };
      await writeFile(
        path.join(directory, "package.json"),
        JSON.stringify({ private: true, scripts })
      );
      await cp(
        path.join(pnpmProfile, ".markdownlint-cli2.jsonc"),
        path.join(directory, ".markdownlint-cli2.jsonc")
      );
      await cp(path.join(pnpmProfile, "rules"), path.join(directory, "rules"), {
        filter: (source) => !source.endsWith(".test.ts"),
        recursive: true
      });
      await writeFile(
        path.join(directory, "README.md"),
        "# Target\n\nReady.\n"
      );
      await writeFile(
        path.join(directory, "gradlew"),
        "#!/usr/bin/env sh\n# vim: set fileencoding=utf-8 :\nset -e\nprintf '%s\\n' \"$*\" >> gradle-calls.txt\n"
      );
      await chmod(path.join(directory, "gradlew"), 0o755);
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
        "user.name=Hook Fixture",
        "-c",
        "user.email=fixture@example.invalid"
      ];
      const git = (...args: string[]) =>
        spawnSync("git", [...identity, ...args], options);
      check(git("init", "--initial-branch=main").status).toBe(0);
      check(git("add", ".").status).toBe(0);
      check(git("commit", "-m", "Initial fixture").status).toBe(0);
      const remote = path.join(directory, "remote.git");
      check(git("init", "--bare", remote).status).toBe(0);
      check(git("remote", "add", "origin", remote).status).toBe(0);
      await cp(
        path.join(gradleProfile, ".husky"),
        path.join(directory, ".husky"),
        {
          recursive: true
        }
      );
      const preparation = await fixture.run("pnpm", ["prepare"], options);
      check(preparation.status).toBe(0);
      check(
        git("config", "--get", "core.hooksPath").stdout.toString().trim()
      ).toBe(".husky/_");
      await writeFile(
        path.join(directory, "README.md"),
        valid ? "# Target\n\nChanged.\n" : "# First\n\n# Second\n"
      );
      check(git("add", "README.md").status).toBe(0);
      const gitArguments =
        hook === "pre-commit"
          ? ["commit", "-m", "Changed fixture"]
          : ["push", "origin", "main"];
      const result =
        entrypoint === "pnpm"
          ? await fixture.run("pnpm", ["run", hook], options)
          : await fixture.run("git", [...identity, ...gitArguments], options);
      check(result.error).toBeUndefined();
      if (valid) {
        check(result.status).toBe(0);
        check(
          await readFile(path.join(directory, "gradle-calls.txt"), "utf-8")
        ).toBe(buildSrc ? ":check :buildSrc:check\n" : "ktlintCheck check\n");
      } else {
        check(result.status).toBe(1);
        await check(
          readFile(path.join(directory, "gradle-calls.txt"))
        ).rejects.toMatchObject({ code: "ENOENT" });
        if (hook === "pre-commit") {
          check(git("log", "-1", "--format=%s").stdout.toString().trim()).toBe(
            "Initial fixture"
          );
        } else {
          check(
            git("--git-dir", remote, "show-ref", "refs/heads/main").status
          ).toBe(1);
        }
      }
    }
  );
});
