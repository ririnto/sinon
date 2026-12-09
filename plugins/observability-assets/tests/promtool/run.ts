import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  DecompressionStream,
  ReadableStream,
  WritableStream
} from "node:stream/web";
import { fileURLToPath, pathToFileURL } from "node:url";

import { entries } from "tar";
import type { ReadEntry } from "tar";

/**
 * Verifies a release archive before selecting its regular executable file.
 * Rejects missing, ambiguous, and mismatched release checksums.
 * Returns binary bytes without extracting archive paths to disk.
 */
export const verifiedExecutable = async (
  bytes: Uint8Array,
  checksumIndex: string,
  archiveName: string,
  executableMember: string
): Promise<Buffer> => {
  const checksums = checksumIndex
    .split(/\r?\n/u)
    .map((line) => line.trim().split(/\s+/u))
    .filter((fields) => fields[1]?.replace(/^\*/u, "") === archiveName);
  if (
    checksums.length !== 1 ||
    !/^[a-f0-9]{64}$/u.test(checksums[0]?.[0] ?? "") ||
    createHash("sha256").update(bytes).digest("hex") !== checksums[0]?.[0]
  ) {
    throw new Error(`Invalid official release checksum for ${archiveName}`);
  }
  await verifyGzip(bytes);
  const selectedEntries = new Set<ReadEntry>();
  const chunks: Buffer[] = [];
  for await (const entry of entries(bytes, { strict: true })) {
    if (entry.path === executableMember) {
      selectedEntries.add(entry);
      if (
        selectedEntries.size === 1 &&
        (entry.type === "File" || entry.type === "OldFile")
      ) {
        for await (const chunk of entry.body) {
          chunks.push(Buffer.from(chunk));
        }
      }
    }
  }
  if (selectedEntries.size === 0) {
    throw new Error(`Missing release executable ${executableMember}`);
  }
  if (selectedEntries.size !== 1) {
    throw new Error(`Ambiguous release executable ${executableMember}`);
  }
  const [executable] = selectedEntries;
  if (executable?.type !== "File" && executable?.type !== "OldFile") {
    throw new Error(`Nonregular release executable ${executableMember}`);
  }
  return Buffer.concat(chunks);
};

const maximumDecompressedBytes = 256 * 1024 * 1024;

const verifyGzip = async (bytes: Uint8Array): Promise<void> => {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    let remainingRatioBytes = bytes.byteLength * 1000;
    let decompressedBytes = 0;
    await ReadableStream.from([bytes])
      .pipeThrough(new DecompressionStream("gzip"))
      .pipeTo(
        new WritableStream<Uint8Array>({
          write(chunk) {
            remainingRatioBytes -= chunk.byteLength;
            decompressedBytes += chunk.byteLength;
            if (
              remainingRatioBytes < 0 ||
              decompressedBytes > maximumDecompressedBytes
            ) {
              throw Object.assign(
                new Error("Gzip archive exceeds the maximum decompressed size"),
                { code: "TAR_ABORT", tarCode: "TAR_ABORT" }
              );
            }
          }
        })
      );
  }
};

const releaseAsset = async (
  url: string,
  signal: AbortSignal
): Promise<Response> => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Release download failed: ${response.status} ${url}`);
  }
  return response;
};

/**
 * Downloads the archive and checksum index for a verified release.
 */
export const downloadReleaseAssets = async (
  archiveUrl: string,
  checksumUrl: string
): Promise<readonly [Uint8Array, string]> => {
  const controller = new AbortController();
  const archive = (async () => {
    const response = await releaseAsset(archiveUrl, controller.signal);
    return new Uint8Array(await response.arrayBuffer());
  })();
  const checksums = (async () => {
    const response = await releaseAsset(checksumUrl, controller.signal);
    return await response.text();
  })();
  try {
    return await Promise.all([archive, checksums]);
  } catch (error) {
    controller.abort();
    await Promise.allSettled([archive, checksums]);
    throw error;
  }
};

const installPromtool = async (directory: string): Promise<string> => {
  const manifest: unknown = JSON.parse(
    await readFile(new URL("../../package.json", import.meta.url), "utf-8")
  );
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("config" in manifest) ||
    typeof manifest.config !== "object" ||
    manifest.config === null ||
    !("promtoolVersion" in manifest.config)
  ) {
    throw new Error("package.json must configure a stable promtoolVersion");
  }
  const version = manifest.config.promtoolVersion;
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/u.test(version)) {
    throw new Error("package.json must configure a stable promtoolVersion");
  }
  const platform = new Map<string, string>([
    ["darwin", "darwin"],
    ["linux", "linux"],
    ["win32", "windows"]
  ]).get(process.platform);
  const architecture = new Map<string, string>([
    ["arm64", "arm64"],
    ["x64", "amd64"]
  ]).get(process.arch);
  if (platform === undefined || architecture === undefined) {
    throw new Error(
      `Unsupported Promtool host: ${process.platform}/${process.arch}`
    );
  }
  const archiveRoot = `prometheus-${version}.${platform}-${architecture}`;
  const archiveName = `${archiveRoot}.tar.gz`;
  const executableName =
    process.platform === "win32" ? "promtool.exe" : "promtool";
  const releaseUrl = `https://github.com/prometheus/prometheus/releases/download/v${version}`;
  const [archiveBytes, checksumIndex] = await downloadReleaseAssets(
    `${releaseUrl}/${archiveName}`,
    `${releaseUrl}/sha256sums.txt`
  );
  const executablePath = path.join(directory, executableName);
  await writeFile(
    executablePath,
    await verifiedExecutable(
      archiveBytes,
      checksumIndex,
      archiveName,
      `${archiveRoot}/${executableName}`
    )
  );
  await chmod(executablePath, 0o755);
  return executablePath;
};

/**
 * Runs a child command and returns its exit status.
 */
export const execute = async (
  binary: string,
  args: readonly string[],
  cwd?: string
): Promise<number> => {
  const child = spawn(binary, [...args], { cwd, stdio: "inherit" });
  let interruptedBy: "SIGINT" | "SIGTERM" | undefined;
  let spawnError: Error | undefined;
  let spawnListener: (() => void) | undefined;
  const closed =
    Promise.withResolvers<readonly [number | null, NodeJS.Signals | null]>();
  const onError = (error: Error): void => {
    spawnError = error;
  };
  const onClose = (
    code: number | null,
    signal: NodeJS.Signals | null
  ): void => {
    closed.resolve([code, signal]);
  };
  child.once("error", onError);
  child.once("close", onClose);
  const forwardSignal = (signal: "SIGINT" | "SIGTERM"): void => {
    interruptedBy ??= signal;
    if (child.pid === undefined) {
      if (spawnListener === undefined) {
        const onSpawn = (): void => {
          child.removeListener("spawn", onSpawn);
          if (spawnListener === onSpawn) {
            spawnListener = undefined;
          }
          if (interruptedBy !== undefined) {
            child.kill(interruptedBy);
          }
        };
        spawnListener = onSpawn;
        child.once("spawn", onSpawn);
      }
    } else {
      child.kill(signal);
    }
  };
  const onSigint = (): void => {
    forwardSignal("SIGINT");
  };
  const onSigterm = (): void => {
    forwardSignal("SIGTERM");
  };
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  try {
    const [code, signal] = await closed.promise;
    if (spawnError !== undefined) {
      throw spawnError;
    }
    let status: number;
    if (interruptedBy === "SIGINT") {
      status = 130;
    } else if (interruptedBy === "SIGTERM") {
      status = 143;
    } else if (typeof code === "number") {
      status = code;
    } else {
      throw new TypeError(`Promtool terminated by signal ${signal}`);
    }
    return status;
  } finally {
    child.removeListener("error", onError);
    child.removeListener("close", onClose);
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    if (spawnListener !== undefined) {
      child.removeListener("spawn", spawnListener);
    }
  }
};

const main = async (args: readonly string[]): Promise<number> => {
  const directory = await mkdtemp(path.join(tmpdir(), "sinon-promtool-"));
  try {
    const binary = await installPromtool(directory);
    let status: number;
    if (args.length === 0) {
      const ruleExit = await execute(binary, [
        "check",
        "rules",
        fileURLToPath(new URL("alerts/api-errors.rules.yaml", import.meta.url))
      ]);
      status =
        ruleExit === 0
          ? await execute(binary, [
              "test",
              "rules",
              fileURLToPath(
                new URL("alerts/api-errors.test.yaml", import.meta.url)
              )
            ])
          : ruleExit;
    } else {
      status = await execute(binary, args, process.env.INIT_CWD);
    }
    return status;
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
};

if (
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  process.exitCode = await main(process.argv.slice(2));
}
