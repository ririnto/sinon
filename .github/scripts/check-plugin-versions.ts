import { globSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const claudeCatalog = ".claude-plugin/marketplace.json";
const codexCatalog = ".agents/plugins/marketplace.json";
const versionPattern = /^\d{4}\.\d{2}\.\d{2}-[1-9]\d*$/u;
const versionsByPlugin = new Map<
  string,
  { readonly location: string; readonly version: string }[]
>();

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

const report = (message: string): void => {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
};

const checkVersion = (
  value: unknown,
  location: string,
  directory?: string
): void => {
  if (typeof value !== "string" || !versionPattern.test(value)) {
    report(`${location}: expected version in yyyy.MM.dd-seq format`);
  } else if (directory !== undefined) {
    const versions = versionsByPlugin.get(directory) ?? [];
    versions.push({ location, version: value });
    versionsByPlugin.set(directory, versions);
  }
};

const names = new Map<string, string>();
const directories = new Map<string, string>();
const checkName = (
  name: unknown,
  location: string,
  directory: string
): void => {
  const previous = names.get(directory);
  if (typeof name !== "string" || name.length === 0) {
    report(`${location}: missing local plugin name`);
  } else if (previous !== undefined && name !== previous) {
    report(`${location}: expected ${previous} for ${directory}, got ${name}`);
  } else {
    const other = directories.get(name);
    if (other !== undefined && other !== directory) {
      report(`${location}: ${name} identifies both ${other} and ${directory}`);
    }
    directories.set(name, directory);
    names.set(directory, name);
  }
};

for (const [file, host] of [
  [claudeCatalog, ".claude-plugin"],
  [codexCatalog, ".codex-plugin"]
] as const) {
  const required = new Set<string>();
  for (const manifest of globSync(`plugins/*/${host}/plugin.json`, {
    cwd: root
  }).toSorted()) {
    const directory = path.dirname(path.dirname(manifest));
    const { name, version } = readObject(manifest);
    checkName(name, manifest, directory);
    checkVersion(version, manifest, directory);
    required.add(directory);
  }
  const catalog = readObject(file);
  if (file === claudeCatalog) {
    checkVersion(catalog.version, file);
  }
  if (!Array.isArray(catalog.plugins)) {
    throw new TypeError(`${file} must contain a plugins array`);
  }
  const listed = new Set<string>();
  const listedNames = new Set<string>();
  const plugins: readonly unknown[] = catalog.plugins;
  for (const [index, plugin] of plugins.entries()) {
    if (!isRecord(plugin)) {
      throw new TypeError(`${file} plugins[${index}] must be an object`);
    }
    const { name, source, version } = plugin;
    if (typeof name === "string") {
      if (listedNames.has(name)) {
        report(`${file} plugins[${index}]: duplicate plugin name ${name}`);
      }
      listedNames.add(name);
    }
    if (
      typeof source === "string" ||
      (isRecord(source) && source.source === "local")
    ) {
      const location = `${file} plugins[${index}]`;
      const localPath = typeof source === "string" ? source : source.path;
      if (
        typeof localPath !== "string" ||
        !localPath.startsWith("./") ||
        localPath.split("/").includes("..") ||
        localPath.startsWith("././") ||
        localPath.startsWith(".//")
      ) {
        report(`${location}: expected a relative local plugin path`);
      } else {
        const directory = path.relative(root, path.resolve(root, localPath));
        if (
          path.dirname(directory) !== "plugins" ||
          lstatSync(path.join(root, directory), {
            throwIfNoEntry: false
          })?.isDirectory() !== true
        ) {
          report(`${location}: expected a plugin directory at ${localPath}`);
        } else {
          checkName(name, location, directory);
          checkVersion(version, location, directory);
          const hasManifest = required.delete(directory);
          if (listed.has(directory)) {
            report(`${location}: duplicate listing for ${directory}`);
          } else if (!hasManifest && file === codexCatalog) {
            report(
              `${location}: missing native Codex manifest at ${localPath}`
            );
          }
          listed.add(directory);
        }
      }
    }
  }
  for (const directory of required) {
    report(`${file}: missing listing for ${directory}`);
  }
}

for (const [directory, versions] of versionsByPlugin) {
  if (new Set(versions.map(({ version }) => version)).size > 1) {
    report(
      `${directory}: conflicting versions: ${versions
        .map(({ location, version }) => `${location} = ${version}`)
        .join(", ")}`
    );
  }
}
