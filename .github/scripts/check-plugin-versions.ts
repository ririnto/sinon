import { globSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

const root = realpathSync(path.resolve(import.meta.dirname, "../.."));
const versionPattern = /^\d{4}\.\d{2}\.\d{2}-[1-9]\d*$/u;
const codexPackages = new Set<string>();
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

const report = (location: string, message: string): void => {
  process.stderr.write(`${location}: ${message}\n`);
  process.exitCode = 1;
};

const checkVersion = (
  value: unknown,
  location: string,
  pluginDirectory?: unknown
): void => {
  if (typeof value !== "string" || !versionPattern.test(value)) {
    report(location, "expected version in yyyy.MM.dd-seq format");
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
  const { name, version } = readObject(file);
  const directory = path.dirname(path.dirname(file));
  if (name !== path.basename(directory)) {
    report(
      file,
      `set name to the package directory name ${path.basename(directory)}`
    );
  }
  if (path.basename(path.dirname(file)) === ".codex-plugin") {
    codexPackages.add(directory);
  }
  checkVersion(version, file, directory);
}

for (const file of globSync("plugins/*/plugin.json", {
  cwd: root
}).toSorted()) {
  report(file, "place the Codex manifest in .codex-plugin/plugin.json");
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
    if (isRecord(plugin)) {
      const { name, source, version } = plugin;
      const location = `${file} plugins[${index}]`;
      const local =
        typeof source === "string" ||
        (isRecord(source) && source.source === "local");
      if (local) {
        const sourcePath = typeof source === "string" ? source : source.path;
        if (
          typeof sourcePath !== "string" ||
          !/^\.\/plugins\/[^/\\]+\/?$/u.test(sourcePath) ||
          typeof name !== "string" ||
          name === "." ||
          name === ".." ||
          path.posix.basename(sourcePath) !== name
        ) {
          report(location, "use ./plugins/<name> as the local source");
        } else {
          const directory = path.resolve(root, sourcePath);
          if (
            statSync(directory, { throwIfNoEntry: false })?.isDirectory() !==
              true ||
            realpathSync(directory) !== directory
          ) {
            report(
              location,
              "use an existing package directory inside plugins/"
            );
          } else if (
            file !== claudeCatalog &&
            !codexPackages.has(path.relative(root, directory))
          ) {
            report(
              location,
              "add .codex-plugin/plugin.json to the local package"
            );
          }
          checkVersion(version, location, sourcePath);
        }
      }
    }
  }
}

for (const [directory, versions] of versionsByPlugin) {
  if (new Set(versions.map(({ version }) => version)).size > 1) {
    report(
      directory,
      `conflicting versions: ${versions
        .map(({ location, version }) => `${location} = ${version}`)
        .join(", ")}`
    );
  }
}
