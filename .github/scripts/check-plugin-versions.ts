import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const versionPattern = /^\d{4}\.\d{2}\.\d{2}-[1-9]\d*$/u;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readObject = (file: string): Record<string, unknown> => {
  const document: unknown = JSON.parse(
    readFileSync(path.join(root, file), "utf-8")
  );
  if (!isRecord(document)) {
    throw new TypeError(`${file} must contain a JSON object`);
  }
  return document;
};

const checkVersion = (value: unknown, location: string): void => {
  if (typeof value !== "string" || !versionPattern.test(value)) {
    process.stderr.write(
      `${location}: expected version in yyyy.MM.dd-seq format\n`
    );
    process.exitCode = 1;
  }
};

for (const file of globSync("plugins/*/.{claude,codex}-plugin/plugin.json", {
  cwd: root
}).toSorted()) {
  checkVersion(readObject(file).version, file);
}

const claudeCatalog = ".claude-plugin/marketplace.json";
for (const file of [claudeCatalog, ".agents/plugins/marketplace.json"]) {
  const catalog = readObject(file);
  if (file === claudeCatalog) {
    checkVersion(catalog.version, file);
  }
  if (!Array.isArray(catalog.plugins)) {
    throw new TypeError(`${file} must contain a plugins array`);
  }
  const plugins: readonly unknown[] = catalog.plugins;
  for (const [index, plugin] of plugins.entries()) {
    if (
      isRecord(plugin) &&
      ((typeof plugin.source === "string" &&
        plugin.source.startsWith("./plugins/")) ||
        (isRecord(plugin.source) && plugin.source.source === "local"))
    ) {
      checkVersion(plugin.version, `${file} plugins[${index}]`);
    }
  }
}
