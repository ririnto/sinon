import { spawnSync } from "node:child_process";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtempDisposable,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setImmediate, setTimeout as delay } from "node:timers/promises";

import { expect, test, vi } from "vitest";

import { materializeSample } from "../scripts/materialize-sample.js";
import {
  createCommandFixture,
  drainWithin,
  settleWithin,
  waitForFixtureTasks
} from "./fixture-command.ts";

const failureResultBoundMs = 1000;
const overlapWindowMs = 400;

const samples = [
  ["cargo-workspace", "Cargo.toml"],
  ["go-workspace", "go.work"],
  ["gradle-multi-module", "settings.gradle.kts"],
  ["maven-reactor", "pom.xml"],
  ["pnpm-workspace", "pnpm-workspace.yaml"],
  ["uv-workspace", "pyproject.toml"]
] as const;

const runMaterializer = (script: string, target: string) =>
  spawnSync(process.execPath, [
    script,
    "--sample",
    "go-workspace",
    "--target",
    target
  ]);

test.concurrent.for(samples)(
  "materializes %s into an independent empty directory",
  async ([name, manifest], { expect: check }) => {
    await using fixture = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-sample-")
    );
    const directory = fixture.path;
    await materializeSample(name, directory);
    const copied = await stat(path.join(directory, manifest));
    check(copied.isFile()).toBe(true);
    if (name === "go-workspace") {
      const script = "scripts/go-tools.sh";
      check(await readFile(path.join(directory, script), "utf-8")).toBe(
        await readFile(
          path.resolve(import.meta.dirname, "../tooling/go", script),
          "utf-8"
        )
      );
    }
    if (name === "pnpm-workspace") {
      const files = await readdir(directory);
      check(files).toContain("oxfmt.config.ts");
      check(files).toContain("oxlint.config.ts");
      check(files).not.toContain("oxfmt.config.sample.ts");
      check(files).not.toContain("oxlint.config.sample.ts");
    }
    if (name === "gradle-multi-module") {
      const ruleset = path.join(
        directory,
        "buildSrc/src/main/resources/META-INF/services/io.github.ktlint.core.cli.ruleset.core.api.RuleSetV2Provider"
      );
      check(await readFile(ruleset, "utf-8")).toContain(
        "com.ririnto.sinon.harness.ktlint.RuleSetProvider"
      );
      const tests = await readdir(
        path.join(
          directory,
          "buildSrc/src/test/kotlin/com/ririnto/sinon/harness/ktlint"
        )
      );
      check(tests.length).toBeGreaterThan(0);
      await check(
        stat(path.join(directory, "buildSrc/settings.gradle.kts"))
      ).rejects.toThrow();
    }
  }
);

test("the money suite ignores invoice failures and reports its own", async ({
  signal
}) => {
  await using fixture = await createCommandFixture("sinon-money-");
  await materializeSample("pnpm-workspace", fixture.directory);
  await writeFile(
    path.join(fixture.directory, "packages/invoice/src/broken.test.ts"),
    'throw new Error("broken invoice");\n'
  );
  const passing = await fixture.run("pnpm", ["check:test:money"], { signal });
  expect(passing.status, passing.stderr.toString()).toBe(0);
  await writeFile(
    path.join(fixture.directory, "packages/money/src/broken.test.ts"),
    'throw new Error("broken money");\n'
  );
  const failing = await fixture.run("pnpm", ["check:test:money"], { signal });
  expect(failing.status).toBe(1);
  expect(failing.stdout.toString() + failing.stderr.toString()).toContain(
    "broken money"
  );
});

test("rejects a nonempty destination before writing", async () => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-sample-")
  );
  const directory = fixture.path;
  await writeFile(path.join(directory, "owned.txt"), "keep");
  await expect(materializeSample("go-workspace", directory)).rejects.toThrow(
    "empty"
  );
  expect(await readFile(path.join(directory, "owned.txt"), "utf-8")).toBe(
    "keep"
  );
});

test("rejects unsafe inputs before writing and excludes generated files", async () => {
  await using fixture = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-sample-fixture-")
  );
  const directory = fixture.path;
  const script = path.join(directory, "scripts/materialize-sample.ts");
  const source = path.join(directory, "samples/go-workspace");
  const target = path.join(directory, "target");
  await waitForFixtureTasks([
    mkdir(path.dirname(script), { recursive: true }),
    mkdir(source, { recursive: true }),
    mkdir(target)
  ]);
  await copyFile(
    path.resolve(import.meta.dirname, "../scripts/materialize-sample.ts"),
    script
  );
  await writeFile(path.join(source, "go.work"), "go 1.27\n");
  await symlink("go.work", path.join(source, "unsafe"));
  expect(runMaterializer(script, target).status).not.toBe(0);
  expect(await readdir(target)).toEqual([]);
  await rm(path.join(source, "unsafe"));
  await mkdir(path.join(source, "node_modules"));
  await symlink("../go.work", path.join(source, "node_modules/link"));
  const inaccessible = path.join(source, "node_modules/blocked");
  await mkdir(inaccessible);
  await chmod(inaccessible, 0);
  await mkdir(path.join(source, ".husky/_"), { recursive: true });
  await writeFile(path.join(source, ".husky/_/generated"), "generated");
  try {
    expect(runMaterializer(script, target).status).toBe(0);
  } finally {
    await chmod(inaccessible, 0o700);
  }
  expect(await readdir(target)).toEqual([".husky", "go.work"]);
  expect(await readdir(path.join(target, ".husky"))).toEqual([]);
});

test("a failed copy settles a started sibling copy before the materializer rejects", async () => {
  const fixture = await createCommandFixture("sinon-sample-copy-");
  const failedTarget = path.join(fixture.directory, "README.md");
  const lateTarget = path.join(fixture.directory, "Taskfile.yaml");
  const failure = Object.assign(new Error("Cannot copy the sample entry"), {
    code: "EACCES"
  });
  const expected = await readFile(
    path.resolve(import.meta.dirname, "../samples/go-workspace/Taskfile.yaml"),
    "utf-8"
  );
  const failureInvoked = Promise.withResolvers<null>();
  const siblingInvoked = Promise.withResolvers<null>();
  const releaseSibling = Promise.withResolvers<null>();
  let copied: string | undefined;
  let failed = false;
  let failedAfterCopy = false;
  let siblingStarted = false;
  using mock = vi.doMock("node:fs/promises", async (importOriginal) => {
    const fs = await importOriginal<typeof import("node:fs/promises")>();
    return {
      ...fs,
      cp: vi.fn<typeof fs.cp>(async (source, destination, options) => {
        if (destination === failedTarget) {
          failed = true;
          failedAfterCopy = copied !== undefined;
          failureInvoked.resolve(null);
          throw failure;
        }
        if (destination === lateTarget) {
          siblingStarted = true;
          siblingInvoked.resolve(null);
          await releaseSibling.promise;
          await fs.cp(source, destination, options);
          copied = await readFile(lateTarget, "utf-8");
        } else {
          await fs.cp(source, destination, options);
        }
      })
    };
  });
  vi.resetModules();
  const { materializeSample: materialize } =
    await import("../scripts/materialize-sample.js");
  let reported = false;
  const materializing = (async () => {
    await using ownedFixture = fixture;
    try {
      await materialize("go-workspace", ownedFixture.directory);
    } finally {
      reported = true;
    }
  })();
  const failureResult = Promise.allSettled([
    settleWithin(failureResultBoundMs, materializing)
  ]);
  await Promise.race([failureResult, siblingInvoked.promise]);
  if (siblingStarted && !failed) {
    await Promise.race([
      failureInvoked.promise,
      delay(overlapWindowMs, false, { ref: false })
    ]);
  }
  await setImmediate();
  const failedWhileHeld = failed;
  const siblingHeld = siblingStarted;
  const reportedWhileHeld = reported;
  releaseSibling.resolve(null);
  const [outcome] = await failureResult;
  await drainWithin(failureResultBoundMs, materializing);
  expect(outcome.status === "rejected" && outcome.reason).toBe(failure);
  if (siblingHeld) {
    expect(reportedWhileHeld).toBe(false);
    expect(failedWhileHeld || failedAfterCopy).toBe(true);
  } else {
    expect(
      failedWhileHeld && reportedWhileHeld,
      "the failure stayed pending without a sibling copy"
    ).toBe(true);
  }
  expect(copied === expected).toBe(siblingStarted);
  await expect(stat(fixture.directory)).rejects.toMatchObject({
    code: "ENOENT"
  });
});

test("a failed copy reports the original error when copies are serialized", async () => {
  const fixture = await createCommandFixture("sinon-sample-serial-");
  const { directory } = fixture;
  const failedTarget = path.join(directory, "README.md");
  const failure = Object.assign(new Error("Cannot copy the sample entry"), {
    code: "EACCES"
  });
  let turn: Promise<unknown> = Promise.resolve();
  let writesAfterRemoval = 0;
  using mock = vi.doMock("node:fs/promises", async (importOriginal) => {
    const fs = await importOriginal<typeof import("node:fs/promises")>();
    return {
      ...fs,
      cp: vi.fn<typeof fs.cp>(async (source, destination, options) => {
        const writing = (async () => {
          await Promise.allSettled([turn]);
          await access(directory).catch(() => {
            writesAfterRemoval += 1;
          });
          if (destination === failedTarget) {
            throw failure;
          }
          await fs.cp(source, destination, options);
        })();
        turn = writing;
        await writing;
      })
    };
  });
  vi.resetModules();
  const { materializeSample: materialize } =
    await import("../scripts/materialize-sample.js");
  const materializing = (async () => {
    await using ownedFixture = fixture;
    await materialize("go-workspace", ownedFixture.directory);
  })();
  await expect(materializing).rejects.toBe(failure);
  await Promise.allSettled([turn]);
  expect(writesAfterRemoval).toBe(0);
  await expect(stat(fixture.directory)).rejects.toMatchObject({
    code: "ENOENT"
  });
});
