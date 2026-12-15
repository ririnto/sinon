import { spawnSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, test } from "vitest";

import {
  createCommandFixture,
  fixtureEnvironment,
  waitForFixtureTasks
} from "./fixture-command.ts";
import { arrayValue, stringValue } from "./structured-value.ts";

const repositoryRoot = path.resolve(import.meta.dirname, "../../..");
const goTask = [
  "go",
  "tool",
  "-modfile=go.mod",
  "github.com/go-task/task/v3/cmd/task"
];
const nativeProfiles = [
  {
    executable: "gradlew",
    nativeCalls: [],
    profile: "gradle",
    testCalls: [["gradlew", "check"]]
  },
  {
    executable: "gradlew",
    nativeCalls: [],
    profile: "kotlin",
    testCalls: [["gradlew", "ktlintCheck", "check"]]
  },
  {
    executable: "gradlew",
    nativeCalls: [],
    profile: "gradle-multi-module",
    testCalls: [["gradlew", ":check", ":buildSrc:check"]]
  },
  {
    executable: "mvnw",
    nativeCalls: [],
    profile: "maven",
    testCalls: [["mvnw", "verify"]]
  },
  {
    executable: "go",
    nativeCalls: ["lint", "format", "nilaway"].map((task) => [...goTask, task]),
    profile: "go",
    testCalls: [[...goTask, "test"]]
  },
  {
    executable: "cargo",
    nativeCalls: [
      ["cargo", "fmt", "--all", "--", "--check"],
      [
        "cargo",
        "clippy",
        "--locked",
        "--workspace",
        "--all-targets",
        "--all-features",
        "--",
        "-D",
        "clippy::cognitive_complexity",
        "-D",
        "warnings",
        "-D",
        "unsafe_op_in_unsafe_fn",
        "-A",
        "clippy::missing_safety_doc"
      ]
    ],
    profile: "rust",
    testCalls: [["cargo", "test", "--locked", "--workspace"]]
  },
  {
    executable: "uv",
    nativeCalls: [
      ["uv", "run", "--locked", "ruff", "check", "--no-fix", "."],
      ["uv", "run", "--locked", "ruff", "format", "--check", "."]
    ],
    profile: "uv",
    testCalls: []
  },
  {
    executable: "go",
    nativeCalls: [["go", "tool", "task", "check:shfmt"]],
    profile: "shell",
    testCalls: []
  }
] as const;

const gitIdentity = [
  "-c",
  "user.name=Native Fixture",
  "-c",
  "user.email=fixture@example.invalid"
];

const git = (
  options: { cwd: string; env: NodeJS.ProcessEnv },
  ...args: string[]
) => spawnSync("git", [...gitIdentity, ...args], options);

const profileTest = test
  .extend("environment", { scope: "file" }, () => ({
    ...fixtureEnvironment(),
    PATH: `${path.join(repositoryRoot, "node_modules/.bin")}${path.delimiter}${process.env.PATH}`
  }))
  .extend(
    "profileRoot",
    { scope: "file" },
    async ({ environment }, { onCleanup }) => {
      const fixture = await createCommandFixture("sinon-native-profiles-");
      try {
        await waitForFixtureTasks(
          nativeProfiles.map(async ({ profile, executable }) => {
            const directory = path.join(fixture.directory, profile);
            await mkdir(directory);
            const sample = profile === "gradle-multi-module";
            const configuration = await fixture.run(
              process.execPath,
              [
                path.resolve(
                  import.meta.dirname,
                  "../scripts",
                  sample ? "materialize-sample.ts" : "configure.ts"
                ),
                "--target",
                directory,
                ...(sample
                  ? ["--sample", profile]
                  : ["--profile", profile, "--eligibility", "eligible"])
              ],
              { env: environment }
            );
            expect(configuration.status, configuration.stderr.toString()).toBe(
              0
            );
            const options = { cwd: directory, env: environment };
            expect(git(options, "init", "--initial-branch=main").status).toBe(
              0
            );
            await writeFile(path.join(directory, "README.md"), "# Target\n");
            expect(git(options, "add", "README.md").status).toBe(0);
            expect(git(options, "commit", "-m", "Initial fixture").status).toBe(
              0
            );
            expect(git(options, "init", "--bare", "remote.git").status).toBe(0);
            expect(
              git(options, "remote", "add", "origin", "remote.git").status
            ).toBe(0);
            await mkdir(path.join(directory, ".bin"));
            await writeFile(
              path.join(
                directory,
                executable === "gradlew" || executable === "mvnw"
                  ? "."
                  : ".bin",
                executable
              ),
              `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
if ("${executable}" === "go" && process.argv[2] === "env") {
  console.log("off");
} else {
  appendFileSync(process.env.HARNESS_FIXTURE_TRACE, JSON.stringify(["${executable}", ...process.argv.slice(2)]) + "\\n");
  if (process.env.HARNESS_FIXTURE_FAIL) process.exit(7);
}
`,
              { mode: 0o755 }
            );
            expect(spawnSync("pnpm", ["prepare"], options).status).toBe(0);
            expect(
              git(options, "config", "--get", "core.hooksPath")
                .stdout.toString()
                .trim()
            ).toBe(".husky/_");
          })
        );
      } catch (error) {
        await fixture[Symbol.asyncDispose]();
        throw error;
      }
      onCleanup(async () => {
        await fixture[Symbol.asyncDispose]();
      });
      return fixture.directory;
    }
  );

describe("native profile checks and Git hooks", () => {
  profileTest.concurrent.for(
    nativeProfiles.flatMap((profile) => [
      { ...profile, command: "check", state: "valid" },
      ...(profile.testCalls.length > 0
        ? [{ ...profile, command: "check:test", state: "valid" }]
        : []),
      ...["pre-commit", "pre-push", "hooks:check"].flatMap((command) =>
        ["valid", "markdown", "native"].map((state) => ({
          ...profile,
          command,
          state
        }))
      )
    ])
  )(
    "$profile $command propagates $state outcomes",
    { timeout: 30_000 },
    async (
      { profile, command, state, nativeCalls, testCalls },
      { environment, expect: check, profileRoot, signal }
    ) => {
      await using fixture = await createCommandFixture("sinon-native-gate-");
      const { directory } = fixture;
      await cp(path.join(profileRoot, profile), directory, { recursive: true });
      const trace = path.join(directory, "native-calls.txt");
      const options = {
        cwd: directory,
        env: {
          ...environment,
          HARNESS_FIXTURE_FAIL: state === "native" ? "1" : "",
          HARNESS_FIXTURE_TRACE: trace,
          PATH: `${path.join(directory, ".bin")}${path.delimiter}${environment.PATH}`
        }
      };
      await writeFile(
        path.join(directory, "README.md"),
        state === "markdown" || command === "check:test"
          ? "# First\n\n# Second\n"
          : "# Changed\n"
      );
      check(git(options, "add", "README.md").status).toBe(0);
      const gitHook = command === "pre-commit" || command === "pre-push";
      const result = await fixture.run(
        gitHook ? "git" : "pnpm",
        gitHook
          ? [
              ...gitIdentity,
              ...(command === "pre-commit"
                ? ["commit", "-m", "Changed fixture"]
                : ["push", "origin", "main"])
            ]
          : [command],
        { ...options, signal }
      );
      check(
        result.status,
        result.stdout.toString() + result.stderr.toString()
      ).toBe(state === "valid" ? 0 : 1);
      if (state === "markdown") {
        await check(readFile(trace)).rejects.toMatchObject({ code: "ENOENT" });
      } else {
        const recordedCalls = await readFile(trace, "utf-8");
        const calls = recordedCalls
          .trim()
          .split("\n")
          .map((line) => arrayValue(JSON.parse(line)).map(stringValue));
        if (state === "native") {
          check(calls.length).toBeGreaterThan(0);
          for (const call of calls) {
            check(
              nativeCalls.length > 0 ? nativeCalls : testCalls
            ).toContainEqual(call);
          }
        } else {
          const expected =
            command === "check:test"
              ? [...testCalls]
              : [...nativeCalls, ...testCalls];
          check(calls).toHaveLength(expected.length);
          check(calls).toEqual(expect.arrayContaining(expected));
          if (gitHook || command === "hooks:check") {
            check(calls.slice(nativeCalls.length)).toEqual(testCalls);
          }
        }
      }
      if (gitHook && state !== "valid") {
        if (command === "pre-commit") {
          check(
            git(options, "log", "-1", "--format=%s").stdout.toString().trim()
          ).toBe("Initial fixture");
        } else {
          check(
            git(
              options,
              "--git-dir",
              "remote.git",
              "show-ref",
              "refs/heads/main"
            ).status
          ).toBe(1);
        }
      }
    }
  );
});
