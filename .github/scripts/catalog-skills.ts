import { lstatSync, readdirSync } from "node:fs";
import path from "node:path";

const inspect = (root: string, relative: string) => {
  const stat = lstatSync(path.join(root, relative), { throwIfNoEntry: false });
  if (stat?.isSymbolicLink() === true) {
    throw new Error(`${relative}: symbolic links are not supported`);
  }
  return stat;
};

interface SkillScan {
  readonly root: string;
  readonly directory: string;
  readonly host: "claude" | "codex" | "portable";
  readonly report: (message: string) => void;
}

const skillEntry = (scan: SkillScan, relative: string): string | undefined => {
  const entry = path.posix.join(relative, "SKILL.md");
  const stat = inspect(scan.root, entry);
  if (stat?.isFile() === true) {
    return entry;
  }
  if (stat !== undefined) {
    scan.report(`${entry}: expected a skill entrypoint`);
  }
  return undefined;
};

const collectSkills = (
  scan: SkillScan,
  relative: string,
  depth: number
): string[] => {
  const { root, directory, host, report } = scan;
  const direct =
    host === "portable" && depth === 0 ? undefined : skillEntry(scan, relative);
  const found = direct === undefined ? [] : [direct];
  if (host === "codex" ? depth === 6 : depth === 1 || direct !== undefined) {
    return found;
  }
  for (const child of readdirSync(path.join(root, relative)).toSorted()) {
    const childPath = path.posix.join(relative, child);
    if (
      inspect(root, childPath)?.isDirectory() === true &&
      !(host === "codex" && child.startsWith("."))
    ) {
      const nested = collectSkills(scan, childPath, depth + 1);
      if (
        depth === 0 &&
        relative !== directory &&
        direct === undefined &&
        nested.length === 0
      ) {
        report(`${childPath}/SKILL.md: expected a skill entrypoint`);
      }
      found.push(...nested);
    }
  }
  return found;
};

const readSkillRoot = (
  scan: SkillScan,
  declared: string | undefined
): string[] => {
  const { root, directory, report } = scan;
  let relative = directory;
  for (const part of (declared ?? "./skills").split("/")) {
    relative = path.posix.join(relative, part);
    const stat = inspect(root, relative);
    if (stat?.isDirectory() !== true) {
      if (declared !== undefined || stat !== undefined) {
        report(`${relative}: expected a skill directory`);
      }
      return [];
    }
  }
  const found = collectSkills(scan, relative, 0);
  if (found.length === 0 && declared !== undefined) {
    report(`${relative}: no skill entrypoints found`);
  }
  return found;
};

const declaredRoots = (scan: SkillScan, declaration: unknown): string[] => {
  if (declaration === undefined) {
    return [];
  }
  const values: readonly unknown[] = Array.isArray(declaration)
    ? declaration
    : [declaration];
  if (!values.every((value) => typeof value === "string")) {
    scan.report(`${scan.directory}: invalid skill path`);
    return [];
  }
  return values.filter((value) => {
    if (
      value.includes("\\") ||
      value.split("/").includes("..") ||
      (scan.host === "claude"
        ? value !== "." && !value.startsWith("./")
        : !value.startsWith("./") || value === "./" || value.startsWith(".//"))
    ) {
      scan.report(`${scan.directory}: invalid skill path`);
      return false;
    }
    return true;
  });
};

export const skillPaths = (
  scan: SkillScan,
  plugin: Record<string, unknown>,
  manifest?: Record<string, unknown>
): string[] => {
  const { host, report } = scan;
  if (host === "portable") {
    return readSkillRoot(scan, undefined).toSorted();
  }
  if (
    host === "claude" &&
    manifest !== undefined &&
    plugin.strict === false &&
    plugin.skills !== undefined
  ) {
    report("conflicting Claude skill declarations with strict: false");
    return [];
  }
  if (
    host === "claude" &&
    manifest?.skills === undefined &&
    plugin.skills === undefined &&
    inspect(scan.root, path.posix.join(scan.directory, "skills")) === undefined
  ) {
    const entry = skillEntry(scan, scan.directory);
    return entry === undefined ? [] : [entry];
  }
  const paths = new Set<string | undefined>(
    host === "claude"
      ? [
          ...declaredRoots(scan, manifest?.skills),
          ...declaredRoots(scan, plugin.skills)
        ]
      : declaredRoots(scan, (manifest ?? plugin).skills)
  );
  if ((host === "claude" || paths.size === 0) && !paths.has("./skills")) {
    paths.add(undefined);
  }
  const found = new Set<string>();
  for (const value of paths) {
    for (const skill of readSkillRoot(scan, value)) {
      found.add(skill);
    }
  }
  return [...found].toSorted();
};
