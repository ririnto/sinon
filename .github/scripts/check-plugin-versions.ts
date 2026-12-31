import { execFileSync } from "node:child_process";
import { globSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";

export const portableSchema =
  "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";

const catalogs = [
  { file: ".claude-plugin/marketplace.json", host: "claude" },
  { file: ".agents/plugins/marketplace.json", host: "codex" }
] as const;
const versionPattern =
  /^(?<year>[1-9]\d{3})\.(?<month>[1-9]\d?)\.(?<day>[1-9]\d?)-[1-9]\d*$/u;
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
    } catch (error) {
      throw new Error(`${file}: expected readable JSON`, { cause: error });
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

const localPathValue = (source: unknown): unknown =>
  isRecord(source) && source.source === "local" ? source.path : source;

export const report = (message: string): void => {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
};

interface Listing {
  host: (typeof catalogs)[number]["host"];
  location: string;
  plugin: Record<string, unknown>;
  directory?: string;
  manifest?: Record<string, unknown>;
}

interface Release {
  readonly location: string;
  readonly version: string;
}

interface PackageIndex {
  readonly byName: Map<string, string>;
  readonly byDirectory: Map<string, string>;
  readonly releases: Map<string, Release[]>;
}

const checkVersion = (value: unknown, location: string): value is string => {
  const fields =
    typeof value === "string" ? versionPattern.exec(value)?.groups : undefined;
  if (fields !== undefined) {
    const year = Number(fields.year);
    const month = Number(fields.month) - 1;
    const day = Number(fields.day);
    const date = new Date(Date.UTC(year, month, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month &&
      date.getUTCDate() === day
    ) {
      return true;
    }
  }
  report(`${location}: expected a valid date version in yyyy.M.d-seq format`);
  return false;
};

const recordPackage = (
  index: PackageIndex,
  directory: string,
  location: string,
  { name, version }: Record<string, unknown>
): void => {
  const previous = index.byDirectory.get(directory);
  if (typeof name !== "string" || name.length === 0) {
    report(`${location}: missing local plugin name`);
  } else if (previous !== undefined && name !== previous) {
    report(`${location}: expected ${previous} for ${directory}, got ${name}`);
  } else {
    const other = index.byName.get(name);
    if (other !== undefined && other !== directory) {
      report(`${location}: ${name} identifies both ${other} and ${directory}`);
    }
    index.byName.set(name, directory);
    index.byDirectory.set(directory, name);
  }
  if (checkVersion(version, location)) {
    const releases = index.releases.get(directory) ?? [];
    releases.push({ location, version });
    index.releases.set(directory, releases);
  }
};

const resolveLocalSource = (
  root: string,
  source: unknown,
  location: string
): { directory: string; localPath: string } | undefined => {
  if (
    typeof source !== "string" &&
    !(isRecord(source) && source.source === "local")
  ) {
    return undefined;
  }
  const localPath = localPathValue(source);
  if (
    typeof localPath !== "string" ||
    !localPath.startsWith("./") ||
    localPath.split("/").includes("..") ||
    localPath.startsWith("././") ||
    localPath.startsWith(".//")
  ) {
    report(`${location}: expected a relative local plugin path`);
    return undefined;
  }
  const directory = path.relative(root, path.resolve(root, localPath));
  if (
    path.dirname(directory) !== "plugins" ||
    lstatSync(path.join(root, directory), {
      throwIfNoEntry: false
    })?.isDirectory() !== true
  ) {
    report(`${location}: expected a plugin directory at ${localPath}`);
    return undefined;
  }
  return { directory, localPath };
};

const advancesVersion = (current: string, previous: string): boolean => {
  const [date = "", sequence = ""] = current.split("-");
  const [previousDate = "", previousSequence = ""] = previous.split("-");
  const dateOrder = date.localeCompare(previousDate, "en", { numeric: true });
  return (
    dateOrder > 0 ||
    (dateOrder === 0 && BigInt(sequence) > BigInt(previousSequence))
  );
};

const compareReleases = (
  root: string,
  revision: string,
  index: PackageIndex
) => {
  if (!/^[a-f\d]{40}$/u.test(revision)) {
    throw new Error(
      "Expected a full base commit SHA for plugin release comparison"
    );
  }
  const changed = new Set(
    execFileSync(
      "git",
      ["diff", "--name-only", "--no-renames", "-z", revision, "--", "plugins/"],
      {
        cwd: root,
        encoding: "utf-8"
      }
    )
      .split("\0")
      .filter(Boolean)
      .map((file) => path.normalize(file.split("/").slice(0, 2).join("/")))
  );
  for (const { file } of catalogs) {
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
          const directory = index.byName.get(entry.name) ?? previous;
          const current = index.releases.get(directory)?.[0]?.version;
          if (
            current !== undefined &&
            (changed.has(directory) ||
              directory !== previous ||
              current !== entry.version) &&
            !advancesVersion(current, entry.version)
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

const indexManifests = (
  root: string,
  host: Listing["host"],
  packages: PackageIndex
) => {
  const required = new Map<string, Record<string, unknown>>();
  const patterns = [`plugins/*/.${host}-plugin/plugin.json`];
  if (host === "codex") {
    patterns.push("plugins/*/plugin.json");
  }
  for (const manifest of globSync(patterns, { cwd: root }).toSorted()) {
    const parent = path.dirname(manifest);
    const portable = path.dirname(parent) === "plugins";
    const directory = portable ? parent : path.dirname(parent);
    const declaration = readObject(root, manifest);
    if (portable && declaration.$schema !== portableSchema) {
      report(`${manifest}: expected a supported Agent Plugins schema`);
    }
    if (required.has(directory)) {
      report(`${directory}: choose one portable or native Codex manifest`);
    }
    recordPackage(packages, directory, manifest, declaration);
    required.set(directory, declaration);
  }
  return required;
};

export const checkCatalogs = (root: string, base?: string): Listing[] => {
  const entries: Listing[] = [];
  const packages: PackageIndex = {
    byName: new Map(),
    byDirectory: new Map(),
    releases: new Map()
  };
  if (
    lstatSync(path.join(root, "plugins"), {
      throwIfNoEntry: false
    })?.isSymbolicLink() === true
  ) {
    throw new Error("plugins: symbolic links are not supported");
  }
  for (const { file, host } of catalogs) {
    const required = indexManifests(root, host, packages);
    const listed = new Set<string>();
    const catalog = readObject(root, file);
    if (host === "claude") {
      checkVersion(catalog.version, file);
    }
    if (!Array.isArray(catalog.plugins)) {
      throw new TypeError(`${file} must contain a plugins array`);
    }
    const listedNames = new Set<string>();
    for (const [index, plugin] of (
      catalog.plugins as readonly unknown[]
    ).entries()) {
      const location = `${file} plugins[${index}]`;
      if (!isRecord(plugin)) {
        throw new TypeError(`${location} must be an object`);
      }
      const listing: Listing = { host, location, plugin };
      entries.push(listing);
      const { name } = plugin;
      if (typeof name === "string") {
        if (listedNames.has(name)) {
          report(`${location}: duplicate plugin name ${name}`);
        }
        listedNames.add(name);
      }
      const local = resolveLocalSource(root, plugin.source, location);
      if (local !== undefined) {
        const { directory } = local;
        recordPackage(packages, directory, location, plugin);
        listing.directory = directory;
        listing.manifest = required.get(directory);
        required.delete(directory);
        if (listed.has(directory)) {
          report(`${location}: duplicate listing for ${directory}`);
        } else if (listing.manifest === undefined && host === "codex") {
          report(
            `${location}: missing portable or native Codex manifest at ${local.localPath}`
          );
        }
        listed.add(directory);
      }
    }
    for (const directory of required.keys()) {
      report(`${file}: missing listing for ${directory}`);
    }
  }
  for (const [directory, releases] of packages.releases) {
    if (new Set(releases.map(({ version }) => version)).size > 1) {
      report(
        `${directory}: conflicting versions: ${releases
          .map(({ location, version }) => `${location} = ${version}`)
          .join(", ")}`
      );
    }
  }
  if (base !== undefined && base !== "") {
    compareReleases(root, base, packages);
  }
  return entries;
};

if (import.meta.main) {
  checkCatalogs(
    path.resolve(import.meta.dirname, "../.."),
    process.argv[2] ?? process.env.PLUGIN_RELEASE_BASE
  );
}
