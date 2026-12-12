import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtempDisposable, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { create } from "tar";
import { test } from "vitest";

import { downloadReleaseAssets, execute, verifiedExecutable } from "./run.js";

const processExists = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") {
      return false;
    }
    throw error;
  }
};

const signalListenerCounts = (): number[] =>
  ["SIGINT", "SIGTERM"].map((signal) => process.listenerCount(signal));

const archiveBytes = async (
  files: Readonly<Record<string, string | Uint8Array>>,
  members: readonly string[] = Object.keys(files)
): Promise<Buffer> => {
  await using directory = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-release-test-")
  );
  const writes = Object.entries(files).map(async ([member, content]) => {
    const target = path.join(directory.path, member);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  });
  for (const result of await Promise.allSettled(writes)) {
    if (result.status === "rejected") {
      throw result.reason;
    }
  }
  return Buffer.from(
    await new Response(
      create({ cwd: directory.path, gzip: true }, [...members])
    ).arrayBuffer()
  );
};

const checksumIndex = (bytes: Uint8Array): string =>
  `${createHash("sha256").update(bytes).digest("hex")}  release.tar.gz`;

test.concurrent.for(["HTTP 503", "truncated body"])(
  "closes both release responses after a %s failure",
  async (failure, { expect, onTestFinished }) => {
    const closed = new Set<string>();
    const pending = new Map<string, ServerResponse>();
    const server = createServer((request, response) => {
      const url = request.url ?? "";
      response.once("close", () => {
        closed.add(url);
      });
      pending.set(url, response);
      if (pending.size === 2) {
        for (const [route, body] of pending) {
          if (failure === "truncated body" && route === "/archive") {
            body.writeHead(200);
            body.write("partial archive", () => {
              body.destroy();
            });
          } else {
            body.writeHead(
              failure === "HTTP 503" && route === "/checksums" ? 503 : 200
            );
            body.write("held response body");
          }
        }
      }
    });
    onTestFinished(async () => {
      const finished = once(server, "close");
      server.close();
      server.closeAllConnections();
      await finished;
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("Missing local server address");
    }
    const base = `http://127.0.0.1:${address.port}`;
    const download = downloadReleaseAssets(
      `${base}/archive`,
      `${base}/checksums`
    );
    await (failure === "HTTP 503"
      ? expect(download).rejects.toThrow("503")
      : expect(download).rejects.toMatchObject({
          cause: { code: "UND_ERR_SOCKET" }
        }));
    await expect
      .poll(() => closed, { timeout: 2000 })
      .toEqual(new Set(["/archive", "/checksums"]));
  }
);

test.skipIf(process.platform === "win32").for(["SIGINT", "SIGTERM"] as const)(
  "stops its child and removes signal listeners on %s",
  { timeout: 10_000 },
  async (interruption, { expect }) => {
    const runnerPath = fileURLToPath(new URL("run.ts", import.meta.url));
    const fixtureSource =
      "console.log(process.pid); setTimeout(() => {}, 30000);";
    const wrapperSource = `import { execute } from ${JSON.stringify(runnerPath)};
const signalCounts = ["SIGINT", "SIGTERM"].map((signal) => process.listenerCount(signal));
const status = await execute(process.execPath, ["-e", ${JSON.stringify(fixtureSource)}]);
if (["SIGINT", "SIGTERM"].some((signal, index) => process.listenerCount(signal) !== signalCounts[index])) {
  throw new Error("execute retained a signal listener");
}
process.exitCode = status;`;
    const wrapper = spawn(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", wrapperSource],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    let childPid: number | undefined;
    try {
      const outputs: unknown[] = await once(wrapper.stdout, "data", {
        signal: AbortSignal.timeout(5000)
      });
      const [output] = outputs;
      if (!Buffer.isBuffer(output)) {
        throw new TypeError("Expected child output bytes");
      }
      childPid = Number(output.toString().trim());
      if (!Number.isInteger(childPid)) {
        throw new TypeError("Fixture child did not report a valid process ID");
      }
      const wrapperClosed = once(wrapper, "close", {
        signal: AbortSignal.timeout(5000)
      });
      wrapper.kill(interruption);
      const closedValues: unknown[] = await wrapperClosed;
      const [code, signal] = closedValues;
      expect(code).toBe(interruption === "SIGINT" ? 130 : 143);
      expect(signal).toBeNull();
      expect(processExists(childPid)).toBe(false);
    } finally {
      if (wrapper.exitCode === null && wrapper.signalCode === null) {
        const wrapperClosed = once(wrapper, "close", {
          signal: AbortSignal.timeout(2000)
        });
        wrapper.kill("SIGKILL");
        await wrapperClosed;
      }
      if (childPid !== undefined && processExists(childPid)) {
        process.kill(childPid, "SIGKILL");
      }
    }
  }
);

test("cleans signal listeners after child success, spawn error, and signal exit", async ({
  expect
}) => {
  const originalListeners = signalListenerCounts();
  await expect(
    execute(process.execPath, ["-e", "process.exit(0)"])
  ).resolves.toBe(0);
  expect(signalListenerCounts()).toEqual(originalListeners);
  await using directory = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-exec-error-")
  );
  await expect(
    execute(path.join(directory.path, "missing-executable"), [])
  ).rejects.toMatchObject({ code: "ENOENT" });
  expect(signalListenerCounts()).toEqual(originalListeners);
  await expect(
    execute(process.execPath, ["-e", 'process.kill(process.pid, "SIGTERM")'])
  ).rejects.toThrow("Promtool terminated by signal SIGTERM");
  expect(signalListenerCounts()).toEqual(originalListeners);
});

const bytesWithoutArchive = new Uint8Array([1]);
const validChecksum = checksumIndex(bytesWithoutArchive);

test.concurrent.for([
  ["mismatched", `${"0".repeat(64)}  release.tar.gz`],
  ["unrelated", validChecksum.replace("release.tar.gz", "other.tar.gz")],
  ["ambiguous", `${validChecksum}\n${validChecksum}`]
])("rejects a %s checksum", async ([, index], { expect }) => {
  await expect(
    verifiedExecutable(
      bytesWithoutArchive,
      index,
      "release.tar.gz",
      "release/promtool"
    )
  ).rejects.toThrow("Invalid official release checksum");
});

test.concurrent("selects only the requested regular executable from a verified archive", async ({
  expect
}) => {
  const payload = Buffer.from([0, 255, 128, 1]);
  const bytes = await archiveBytes({
    "release/promtool": payload,
    "release/unrelated": "other content"
  });
  const executable = await verifiedExecutable(
    bytes,
    checksumIndex(bytes),
    "release.tar.gz",
    "release/promtool"
  );
  expect(executable).toEqual(payload);
});

test.concurrent("rejects a verified archive that omits its executable", async ({
  expect
}) => {
  const bytes = await archiveBytes({ "release/other": "content" });
  await expect(
    verifiedExecutable(
      bytes,
      checksumIndex(bytes),
      "release.tar.gz",
      "release/promtool"
    )
  ).rejects.toThrow("Missing release executable");
});

test.concurrent("rejects duplicate executable entries in a verified archive", async ({
  expect
}) => {
  const bytes = await archiveBytes({ "release/promtool": "executable" }, [
    "release/promtool",
    "release/promtool"
  ]);
  await expect(
    verifiedExecutable(
      bytes,
      checksumIndex(bytes),
      "release.tar.gz",
      "release/promtool"
    )
  ).rejects.toThrow("Ambiguous release executable");
});

test.concurrent("rejects a symbolic link selected as the release executable", async ({
  expect
}) => {
  await using directory = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-release-test-")
  );
  await mkdir(path.join(directory.path, "release"));
  await writeFile(path.join(directory.path, "release/other"), "executable");
  await symlink("other", path.join(directory.path, "release/promtool"));
  const bytes = Buffer.from(
    await new Response(
      create({ cwd: directory.path, gzip: true }, [
        "release/other",
        "release/promtool"
      ])
    ).arrayBuffer()
  );
  await expect(
    verifiedExecutable(
      bytes,
      checksumIndex(bytes),
      "release.tar.gz",
      "release/promtool"
    )
  ).rejects.toThrow("Nonregular release executable");
});

test.concurrent("rejects a verified archive with an invalid format", async ({
  expect
}) => {
  const bytes = new Uint8Array([1]);
  await expect(
    verifiedExecutable(
      bytes,
      checksumIndex(bytes),
      "release.tar.gz",
      "release/promtool"
    )
  ).rejects.toThrow("Unrecognized archive format");
});

test.concurrent("rejects a verified archive with truncated gzip data", async ({
  expect
}) => {
  const archive = await archiveBytes({ "release/promtool": "executable" });
  const bytes = archive.subarray(0, -8);
  await expect(
    verifiedExecutable(
      bytes,
      checksumIndex(bytes),
      "release.tar.gz",
      "release/promtool"
    )
  ).rejects.toMatchObject({ code: "Z_BUF_ERROR" });
});
