import { execFileSync } from "node:child_process";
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

const readObject = (
  file: string,
  revision?: string
): Record<string, unknown> => {
  const document: unknown = JSON.parse(
    revision === undefined
      ? readFileSync(path.join(root, file), "utf-8")
      : execFileSync("git", ["show", `${revision}:${file}`], {
          cwd: root,
          encoding: "utf-8"
        })
  );
  if (!isRecord(document)) {
    throw new TypeError(`${file} must contain a JSON object`);
  }
  return document;
};

const localPathValue = (source: unknown): unknown => {
  if (isRecord(source) && source.source === "local") {
    return source.path;
  }
  return source;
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
      const localPath = localPathValue(source);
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

const base = process.argv[2] ?? process.env.PLUGIN_RELEASE_BASE;
if (base !== undefined && base !== "") {
  if (!/^[a-f\d]{40}$/u.test(base)) {
    throw new Error(
      "Expected a full base commit SHA for plugin release comparison"
    );
  }
  const changed = new Set(
    execFileSync(
      "git",
      ["diff", "--name-only", "--no-renames", "-z", base, "--", "plugins/"],
      {
        cwd: root,
        encoding: "utf-8"
      }
    )
      .split("\0")
      .filter(Boolean)
      .map((file) => path.normalize(file.split("/").slice(0, 2).join("/")))
  );
  for (const file of [claudeCatalog, codexCatalog]) {
    const { plugins } = readObject(file, base);
    if (!Array.isArray(plugins)) {
      throw new TypeError(
        `${file} must contain a plugins array at the comparison base`
      );
    }
    for (const entry of plugins as readonly unknown[]) {
      if (
        isRecord(entry) &&
        typeof entry.name === "string" &&
        typeof entry.version === "string"
      ) {
        const previousPath = localPathValue(entry.source);
        if (typeof previousPath === "string") {
          const previous = path.relative(
            root,
            path.resolve(root, previousPath)
          );
          const directory = directories.get(entry.name) ?? previous;
          const current = versionsByPlugin.get(directory)?.[0]?.version;
          if (
            current !== undefined &&
            (changed.has(directory) ||
              directory !== previous ||
              current !== entry.version) &&
            current.localeCompare(entry.version, "en", { numeric: true }) <= 0
          ) {
            report(
              `${file}: advance ${directory} beyond ${entry.version} for changed package contents`
            );
          }
        }
      }
    }
  }
}
