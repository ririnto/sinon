import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  cp,
  mkdir,
  mkdtempDisposable,
  readFile,
  writeFile
} from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, onTestFinished, test, vi } from "vitest";
import { parseDocument } from "yaml";

import { configureBaseline } from "../scripts/configure.js";

test.skipIf(
  process.env.HARNESS_GO_DOCS_TEST === undefined ||
    process.env.HARNESS_GO_DOCS_TEST === ""
)(
  "the generated Go profile serves its module's API documentation",
  async ({ signal }) => {
    const temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-go-docs-")
    );
    onTestFinished(async () => {
      await temporary.remove();
    });
    const directory = temporary.path;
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
      if (
        child.exitCode === null &&
        child.signalCode === null &&
        child.pid !== undefined
      ) {
        process.kill(-child.pid, "SIGTERM");
        await once(child, "exit");
      }
    });
    const page = await vi.waitUntil(
      async () => {
        if (child.exitCode !== null || child.signalCode !== null) {
          throw new Error(
            output || "Go documentation server exited during startup"
          );
        }
        const response = await fetch(
          `http://127.0.0.1:${address.port}/example.com/harness-docs`,
          { signal }
        ).catch((error: unknown) => {
          if (
            error instanceof TypeError &&
            error.cause instanceof Error &&
            "code" in error.cause &&
            error.cause.code === "ECONNREFUSED"
          ) {
            return null;
          }
          throw error;
        });
        if (response?.ok === true) {
          return await response.text();
        }
        await response?.body?.cancel();
        return null;
      },
      { timeout: 180_000 }
    );
    expect(page, output).toContain("Label returns the display label for id");
    expect(page).toContain("ErrEmptyID");
  },
  240_000
);

test.skipIf(
  process.env.HARNESS_GO_DOCS_TEST === undefined ||
    process.env.HARNESS_GO_DOCS_TEST === ""
)(
  "Go lint accepts undocumented declarations and reports unused documentation links",
  async () => {
    await using temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-go-doc-lint-")
    );
    const directory = temporary.path;
    await cp(path.join(import.meta.dirname, "fixtures/go-api"), directory, {
      recursive: true
    });
    await configureBaseline(directory, "go", "eligible");
    const config = parseDocument(
      await readFile(
        path.join(import.meta.dirname, "../tooling/go/.golangci.yaml"),
        "utf-8"
      )
    );
    config.setIn(["issues", "fix"], true);
    await writeFile(path.join(directory, ".golangci.yaml"), String(config));
    const run = (script: string) =>
      spawnSync("pnpm", ["run", script], {
        cwd: directory,
        encoding: "utf-8",
        env: { ...process.env, GOWORK: "off" }
      });
    const setup = run("go:tools");
    expect(setup.status, setup.stderr).toBe(0);
    await mkdir(path.join(directory, "fallback"));
    await writeFile(
      path.join(directory, "fallback/label.go"),
      'package fallback\n\nimport _ "image/png"\n\nfunc Label() string {\n\treturn "Unknown"\n}\n'
    );
    const source = path.join(directory, "lookup.go");
    const correct = await readFile(source, "utf-8");
    const passing = run("check:go:lint");
    expect(passing.status, passing.stdout + passing.stderr).toBe(0);
    const invalid = correct.replace(
      "// It returns [ErrEmptyID] when id is empty.\n",
      "// It returns [ErrEmptyID] when id is mispelled.\n//\n// [unused]: https://example.com\n"
    );
    await writeFile(source, invalid);
    const warning = run("check:go:lint");
    expect(warning.status).not.toBe(0);
    expect(warning.stdout).toContain("godoc has unused link");
    expect(warning.stdout).toContain("misspell");
    expect(await readFile(source, "utf-8")).toBe(invalid);
    await writeFile(source, correct);
    expect(run("check:go:lint").status).toBe(0);
  },
  120_000
);
