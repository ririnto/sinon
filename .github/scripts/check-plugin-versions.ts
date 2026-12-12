import { execFileSync } from "node:child_process";
import { globSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";

const claudeCatalog = ".claude-plugin/marketplace.json";
const codexCatalog = ".agents/plugins/marketplace.json";
const versionPattern = /^\d{4}\.\d{2}\.\d{2}-[1-9]\d*$/u;
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readObject = (
  root: string,
  file: string,
  revision?: string
): Record<string, unknown> => {
  let document: unknown;
  if (revision === undefined) {
    let location = root;
    for (const part of file.split(path.sep)) {
      location = path.join(location, part);
      if (
        lstatSync(location, { throwIfNoEntry: false })?.isSymbolicLink() ===
        true
      ) {
        throw new Error(`${file}: symbolic links are not supported`);
      }
    }
    if (lstatSync(location, { throwIfNoEntry: false })?.isFile() !== true) {
      throw new Error(`${file}: expected a regular file`);
    }
    try {
      document = JSON.parse(readFileSync(location, "utf-8"));
    } catch {
      throw new Error(`${file}: expected readable JSON`);
    }
  } else {
    document = JSON.parse(
      execFileSync("git", ["show", `${revision}:${file}`], {
        cwd: root,
        encoding: "utf-8"
      })
    );
  }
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

export const report = (message: string): void => {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
};

interface Listing {
  host: "claude" | "codex";
  location: string;
  plugin: Record<string, unknown>;
  directory?: string;
  manifest?: Record<string, unknown>;
}

export const checkCatalogs = (root: string, base?: string): Listing[] => {
  const entries: Listing[] = [];
  const versionsByPlugin = new Map<
    string,
    { readonly location: string; readonly version: string }[]
  >();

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
        report(
          `${location}: ${name} identifies both ${other} and ${directory}`
        );
      }
      directories.set(name, directory);
      names.set(directory, name);
    }
  };

  if (
    lstatSync(path.join(root, "plugins"), {
      throwIfNoEntry: false
    })?.isSymbolicLink() === true
  ) {
    throw new Error("plugins: symbolic links are not supported");
  }
  const inspectHost = (file: string, host: string): void => {
    const required = new Map<string, Record<string, unknown>>();
    const listed = new Set<string>();
    const checkLocal = (listing: Listing): void => {
      const {
        location,
        plugin: { name, source, version }
      } = listing;
      if (
        typeof source === "string" ||
        (isRecord(source) && source.source === "local")
      ) {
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
            listing.directory = directory;
            listing.manifest = required.get(directory);
            const hasManifest = required.delete(directory);
            if (listed.has(directory)) {
              report(`${location}: duplicate listing for ${directory}`);
            } else if (!hasManifest && listing.host === "codex") {
              report(
                `${location}: missing native Codex manifest at ${localPath}`
              );
            }
            listed.add(directory);
          }
        }
      }
    };
    for (const manifest of globSync(`plugins/*/${host}/plugin.json`, {
      cwd: root
    }).toSorted()) {
      const directory = path.dirname(path.dirname(manifest));
      const declaration = readObject(root, manifest);
      const { name, version } = declaration;
      checkName(name, manifest, directory);
      checkVersion(version, manifest, directory);
      required.set(directory, declaration);
    }
    const catalog = readObject(root, file);
    if (file === claudeCatalog) {
      checkVersion(catalog.version, file);
    }
    if (!Array.isArray(catalog.plugins)) {
      throw new TypeError(`${file} must contain a plugins array`);
    }
    const listedNames = new Set<string>();
    const plugins: readonly unknown[] = catalog.plugins;
    for (const [index, plugin] of plugins.entries()) {
      if (!isRecord(plugin)) {
        throw new TypeError(`${file} plugins[${index}] must be an object`);
      }
      const { name } = plugin;
      const location = `${file} plugins[${index}]`;
      const listing: Listing = {
        host: file === claudeCatalog ? "claude" : "codex",
        location,
        plugin
      };
      entries.push(listing);
      if (typeof name === "string") {
        if (listedNames.has(name)) {
          report(`${file} plugins[${index}]: duplicate plugin name ${name}`);
        }
        listedNames.add(name);
      }
      checkLocal(listing);
    }
    for (const directory of required.keys()) {
      report(`${file}: missing listing for ${directory}`);
    }
  };

  inspectHost(claudeCatalog, ".claude-plugin");
  inspectHost(codexCatalog, ".codex-plugin");
  for (const [directory, versions] of versionsByPlugin) {
    if (new Set(versions.map(({ version }) => version)).size > 1) {
      report(
        `${directory}: conflicting versions: ${versions
          .map(({ location, version }) => `${location} = ${version}`)
          .join(", ")}`
      );
    }
  }

  const compareReleases = (revision: string) => {
    if (!/^[a-f\d]{40}$/u.test(revision)) {
      throw new Error(
        "Expected a full base commit SHA for plugin release comparison"
      );
    }
    const changed = new Set(
      execFileSync(
        "git",
        [
          "diff",
          "--name-only",
          "--no-renames",
          "-z",
          revision,
          "--",
          "plugins/"
        ],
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
      const { plugins } = readObject(root, file, revision);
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
  };

  if (base !== undefined && base !== "") {
    compareReleases(base);
  }
  return entries;
};

if (import.meta.main) {
  checkCatalogs(
    path.resolve(import.meta.dirname, "../.."),
    process.argv[2] ?? process.env.PLUGIN_RELEASE_BASE
  );
}
