const executable = Bun.which("agent-browser");
const child = Bun.spawn(
  executable === null
    ? ["bun", "x", "agent-browser", "mcp"]
    : [executable, "mcp"],
  { stdio: ["inherit", "inherit", "inherit"] }
);
process.exitCode = await child.exited;
if (child.signalCode !== null) {
  process.kill(process.pid, child.signalCode);
}
