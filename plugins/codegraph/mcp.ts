import process from "node:process";

import { spawn, which } from "bun";

const args =
  process.argv.length > 2 ? process.argv.slice(2) : ["serve", "--mcp"];
const codegraph = which("codegraph");

const command: [string, ...string[]] =
  codegraph === null
    ? [
        which("bun") ?? process.execPath,
        "x",
        "@colbymchenry/codegraph",
        ...args
      ]
    : [codegraph, ...args];
const env = { ...process.env, NODE_USE_SYSTEM_CA: "1" };

try {
  if (process.platform === "win32") {
    const child = spawn(command, {
      env,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit"
    });
    process.exitCode = await child.exited;
  } else if (process.execve) {
    process.execve(command[0], command, env);
  } else {
    throw new Error("CodeGraph requires Bun 1.4.0 or later.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode =
    error instanceof Error && "code" in error && error.code === "ENOENT"
      ? 127
      : 126;
}
