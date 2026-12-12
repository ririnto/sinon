import { lstatSync, readdirSync } from "node:fs";
import path from "node:path";

export const skillPaths = (
  root: string,
  directory: string,
  declared: unknown,
  report: (message: string) => void
): string[] => {
  const values: unknown[] = Array.isArray(declared)
    ? declared
    : [declared === undefined ? "./skills" : declared];
  const found = new Set<string>();
  const inspect = (relative: string) => {
    const stat = lstatSync(path.join(root, relative), {
      throwIfNoEntry: false
    });
    if (stat?.isSymbolicLink() === true) {
      throw new Error(`${relative}: symbolic links are not supported`);
    }
    return stat;
  };
  const collect = (value: unknown): void => {
    if (
      typeof value !== "string" ||
      value.trim() === "" ||
      path.win32.isAbsolute(value) ||
      value.includes("\\") ||
      value.split("/").includes("..")
    ) {
      report(`${directory}: invalid skill path`);
      return;
    }
    let relative = directory;
    for (const part of value.split("/")) {
      relative = path.posix.join(relative, part);
      const stat = inspect(relative);
      if (stat?.isDirectory() !== true) {
        if (declared !== undefined || stat !== undefined) {
          report(`${relative}: expected a skill directory`);
        }
        return;
      }
    }
    const entry = path.posix.join(relative, "SKILL.md");
    const direct = inspect(entry);
    if (direct !== undefined) {
      if (direct.isFile()) {
        found.add(entry);
      } else {
        report(`${entry}: expected a skill entrypoint`);
      }
      return;
    }
    let hasChildren = false;
    for (const child of readdirSync(path.join(root, relative)).toSorted()) {
      const childPath = path.posix.join(relative, child);
      if (inspect(childPath)?.isDirectory() === true) {
        hasChildren = true;
        const skill = path.posix.join(childPath, "SKILL.md");
        if (inspect(skill)?.isFile() === true) {
          found.add(skill);
        } else {
          report(`${skill}: expected a skill entrypoint`);
        }
      }
    }
    if (!hasChildren && declared !== undefined) {
      report(`${relative}: no skill entrypoints found`);
    }
  };
  for (const value of values) {
    collect(value);
  }
  return [...found].toSorted();
};
