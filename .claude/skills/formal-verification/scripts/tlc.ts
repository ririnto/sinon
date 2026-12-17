import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as child from "./child-lifecycle/view.ts";
import * as download from "./download-lifecycle/view.ts";

export const models = [
  { name: "ChildLifecycle", topic: "child-lifecycle", view: child },
  { name: "DownloadLifecycle", topic: "download-lifecycle", view: download }
] as const;

export const runTlc = (
  { name, topic }: (typeof models)[number],
  args: readonly string[],
  dump: boolean
): { status: number; graph?: string } => {
  using temporary = mkdtempDisposableSync(path.join(tmpdir(), "sinon-tlc-"));
  const cli = fileURLToPath(
    new URL("cli.mjs", import.meta.resolve("@tlaplus-plugin/cli/command"))
  );
  const base = fileURLToPath(
    new URL(`../assets/${topic}/${name}`, import.meta.url)
  );
  const graph = path.join(temporary.path, "graph.dot");
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "tlc",
      `-Djava.io.tmpdir=${temporary.path}`,
      "-workers",
      "1",
      "-noGenerateSpecTE",
      "-metadir",
      path.join(temporary.path, "states"),
      ...(dump ? ["-dump", "dot,actionlabels", graph] : []),
      "-config",
      `${base}.cfg`,
      `${base}.tla`,
      ...args
    ],
    {
      cwd: process.env.INIT_CWD === "" ? undefined : process.env.INIT_CWD,
      stdio: "inherit",
      timeout: 60_000
    }
  );
  if (result.error) {
    throw result.error;
  }
  const status = result.status ?? 1;
  return dump && status === 0
    ? { status, graph: readFileSync(graph, "utf-8") }
    : { status };
};
