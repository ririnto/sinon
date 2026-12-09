import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const versionPattern = /^\d{4}\.\d{2}\.\d{2}-[1-9]\d*$/u;
const versionsByPlugin = new Map<
  string,
  { readonly location: string; readonly version: string }[]
>();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const localSourcePath = (source: unknown): string | undefined => {
  if (typeof source === "string") {
    return source.startsWith("./") ? source : undefined;
  }
  if (
    isRecord(source) &&
    source.source === "local" &&
    typeof source.path === "string"
  ) {
    return source.path;
  }
  return undefined;
};

const readObject = (file: string): Record<string, unknown> => {
  const document: unknown = JSON.parse(
    readFileSync(path.join(root, file), "utf-8")
  );
  if (!isRecord(document)) {
    throw new TypeError(`${file} must contain a JSON object`);
  }
  return document;
};

const checkVersion = (
  value: unknown,
  location: string,
  pluginDirectory?: unknown
): void => {
  if (typeof value !== "string" || !versionPattern.test(value)) {
    process.stderr.write(
      `${location}: expected version in yyyy.MM.dd-seq format\n`
    );
    process.exitCode = 1;
  } else if (typeof pluginDirectory === "string") {
    const directory = path.relative(root, path.resolve(root, pluginDirectory));
    const versions = versionsByPlugin.get(directory) ?? [];
    versions.push({ location, version: value });
    versionsByPlugin.set(directory, versions);
  }
};

for (const file of globSync("plugins/*/.{claude,codex}-plugin/plugin.json", {
  cwd: root
}).toSorted()) {
  checkVersion(
    readObject(file).version,
    file,
    path.dirname(path.dirname(file))
  );
}

const claudeCatalog = ".claude-plugin/marketplace.json";
const codexCatalog = ".agents/plugins/marketplace.json";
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
    if (isRecord(plugin)) {
      const { source, version } = plugin;
      const location = `${file} plugins[${index}]`;
      if (typeof source === "string" && source.startsWith("./plugins/")) {
        checkVersion(version, location, source);
      } else if (isRecord(source) && source.source === "local") {
        checkVersion(version, location, source.path);
      }
    }
  }
}

for (const [directory, versions] of versionsByPlugin) {
  if (new Set(versions.map(({ version }) => version)).size > 1) {
    process.stderr.write(
      `${directory}: conflicting versions: ${versions
        .map(({ location, version }) => `${location} = ${version}`)
        .join(", ")}\n`
    );
    process.exitCode = 1;
  }
}

const localEntries = new Map<string, Set<string>>();
for (const file of [claudeCatalog, ".agents/plugins/marketplace.json"]) {
  const catalog = readObject(file);
  if (!Array.isArray(catalog.plugins)) {
    throw new TypeError(`${file} must contain a plugins array`);
  }
  const plugins: readonly unknown[] = catalog.plugins;
  for (const [index, plugin] of plugins.entries()) {
    if (!isRecord(plugin)) {
      continue;
    }
    const { name, source } = plugin;
    if (typeof name !== "string") {
      continue;
    }
    const localPath = localSourcePath(source);
    if (localPath === undefined) {
      continue;
    }
    if (!existsSync(path.resolve(root, localPath))) {
      process.stderr.write(
        `${file} plugins[${index}]: missing local path ${localPath}\n`
      );
      process.exitCode = 1;
    }
    const catalogs = localEntries.get(name) ?? new Set<string>();
    catalogs.add(file);
    localEntries.set(name, catalogs);
  }
}
for (const directory of globSync("plugins/*", { cwd: root }).toSorted()) {
  const name = path.basename(directory);
  const catalogs = localEntries.get(name);
  if (
    existsSync(path.join(root, directory, ".codex-plugin/plugin.json")) &&
    (catalogs === undefined || !catalogs.has(codexCatalog))
  ) {
    process.stderr.write(`${codexCatalog}: local plugin ${name} is missing\n`);
    process.exitCode = 1;
  }
  if (
    existsSync(path.join(root, directory, ".claude-plugin/plugin.json")) &&
    (catalogs === undefined || !catalogs.has(claudeCatalog))
  ) {
    process.stderr.write(`${claudeCatalog}: local plugin ${name} is missing\n`);
    process.exitCode = 1;
  }
}
