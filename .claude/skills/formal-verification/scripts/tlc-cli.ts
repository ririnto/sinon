const hasRunCli = (value: unknown): value is { runCli: () => Promise<void> } =>
  typeof value === "object" &&
  value !== null &&
  "runCli" in value &&
  typeof value.runCli === "function";

const cli: unknown = await import(
  import.meta.resolve("@tlaplus-plugin/cli/command")
);
if (!hasRunCli(cli)) {
  throw new Error("The installed TLA+ CLI does not export runCli.");
}
await cli.runCli();
