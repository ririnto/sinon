const installed = Bun.which("agent-desktop");
const command: [string, ...string[]] =
  installed === null
    ? [Bun.which("bun") ?? process.execPath, "x", "agent-desktop", "mcp"]
    : [installed, "mcp"];
if (process.platform !== "win32" && typeof process.execve === "function") {
  process.execve(command[0], command);
} else {
  process.exit(
    await Bun.spawn(command, { stdio: ["inherit", "inherit", "inherit"] })
      .exited
  );
}
