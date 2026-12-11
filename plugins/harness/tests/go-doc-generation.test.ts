import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { expect, onTestFinished, test } from "vitest";

import { configureBaseline } from "../scripts/configure.js";

const fetchDocumentation = async (
  url: string,
  remaining: number
): Promise<string> => {
  if (remaining === 0) {
    return "";
  }
  try {
    const response = await fetch(url);
    if (response.ok) {
      return await response.text();
    }
  } catch {
    // The server is still starting.
  }
  await delay(500);
  return await fetchDocumentation(url, remaining - 1);
};

test.skipIf(
  process.env.HARNESS_GO_DOCS_TEST === undefined ||
    process.env.HARNESS_GO_DOCS_TEST === ""
)(
  "the generated Go profile serves its module's API documentation",
  async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "sinon-go-docs-"));
    onTestFinished(async () => {
      await rm(directory, { force: true, recursive: true });
    });
    await cp(path.join(import.meta.dirname, "fixtures/go-api"), directory, {
      recursive: true
    });
    await configureBaseline(directory, "go", "eligible");
    const setup = spawnSync("pnpm", ["go:tools"], {
      cwd: directory,
      encoding: "utf-8"
    });
    expect(setup.status, setup.stderr).toBe(0);
    const server = net.createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("No fixture port assigned.");
    }
    server.close();
    await once(server, "close");
    const child = spawn(
      "pnpm",
      ["go:docs", `-http=127.0.0.1:${address.port}`],
      {
        cwd: directory,
        detached: true,
        env: { ...process.env, GOWORK: "off" },
        stdio: "pipe"
      }
    );
    let output = "";
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    onTestFinished(async () => {
      if (child.exitCode === null && child.pid !== undefined) {
        process.kill(-child.pid, "SIGTERM");
        await once(child, "exit");
      }
    });
    const page = await fetchDocumentation(
      `http://127.0.0.1:${address.port}/example.com/harness-docs`,
      120
    );
    expect(page, output).toContain("Label returns the display label for id");
    expect(page).toContain("ErrEmptyID");
  },
  120_000
);

test.skipIf(
  process.env.HARNESS_GO_DOCS_TEST === undefined ||
    process.env.HARNESS_GO_DOCS_TEST === ""
)(
  "Go documentation lint reports an unused link without requiring trivial comments",
  async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "sinon-go-doc-lint-"));
    onTestFinished(async () => {
      await rm(directory, { force: true, recursive: true });
    });
    await cp(path.join(import.meta.dirname, "fixtures/go-api"), directory, {
      recursive: true
    });
    await configureBaseline(directory, "go", "eligible");
    await cp(
      path.join(import.meta.dirname, "../tooling/go/.golangci.yaml"),
      path.join(directory, ".golangci.yaml")
    );
    const run = (script: string, env: NodeJS.ProcessEnv = process.env) =>
      spawnSync("pnpm", ["run", script], {
        cwd: directory,
        encoding: "utf-8",
        env: { ...env, GOWORK: "off" }
      });
    const setup = run("go:tools");
    expect(setup.status, setup.stderr).toBe(0);
    const source = path.join(directory, "lookup.go");
    const correct = await readFile(source, "utf-8");
    const passing = run("check:go:lint");
    expect(passing.status, passing.stdout + passing.stderr).toBe(0);
    const missingRoot = run("check:go:lint", {
      ...process.env,
      ROOT_DIR: path.join(directory, "missing tool root"),
      TASK_X_ENV_PRECEDENCE: "0"
    });
    expect(missingRoot.status).not.toBe(0);
    expect(missingRoot.stderr).toContain("missing tool root");
    await writeFile(
      source,
      correct.replace(
        "// It returns [ErrEmptyID] when id is empty.\n",
        "// It returns [ErrEmptyID] when id is empty.\n//\n// [unused]: https://example.com\n"
      )
    );
    const warning = run("check:go:lint");
    expect(warning.status).not.toBe(0);
    expect(warning.stdout).toContain("godoc has unused link");
    await writeFile(source, correct);
    expect(run("check:go:lint").status).toBe(0);
  },
  120_000
);
