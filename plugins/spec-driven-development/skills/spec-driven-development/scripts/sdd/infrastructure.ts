import { existsSync, readdirSync, statSync } from "node:fs";
import type { Dirent } from "node:fs";
import path from "node:path";

import { sort } from "fast-sort";
import { parse } from "yaml";

import type { MutableRecord } from "./shared.js";

/**
 * Returns the executable name from the environment or the default.
 */
export const cliName = (): string => process.env.SDD_CLI_NAME ?? "sdd";

/**
 * Prints an error message to standard error.
 */
export const fail = (message: string): void => {
  console.error(message);
};

/**
 * Prints a warning message to standard error.
 */
export const warn = (message: string): void => {
  console.error(`WARN: ${message}`);
};

/**
 * Converts a value with JavaScript String coercion, including non-scalar YAML.
 */
export const coerceString: (value: unknown) => string = String;

/**
 * Reports whether a value is an object record rather than an array or null.
 */
export const isRecord = (value: unknown): value is MutableRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Finds the default spec directory from $SDD_SPEC_DIR or ./spec, returning
 * the first path that exists as a directory.
 */
export const resolveDefaultSpecPath = (): string | undefined => {
  let specPath: string | undefined;
  if (existsSync("spec") && statSync("spec").isDirectory()) {
    specPath = "spec";
  } else {
    const envPath = process.env.SDD_SPEC_DIR;
    if (
      envPath !== undefined &&
      envPath.length > 0 &&
      existsSync(envPath) &&
      statSync(envPath).isDirectory()
    ) {
      specPath = envPath;
    }
  }
  return specPath;
};

/**
 * Parses a YAML string into an object record; undefined for non-records and
 * malformed YAML.
 */
export const parseYamlRecord = (text: string): MutableRecord | undefined => {
  try {
    const parsed: unknown = parse(text);
    return isRecord(parsed) ? parsed : undefined;
  } catch (error) {
    if (error instanceof Error) {
      return undefined;
    }
    throw error;
  }
};

/**
 * Converts a value to a TSV-safe string by replacing tab and newline
 * characters with spaces.
 */
export const sanitizeTsvCell = (value: unknown): string => {
  if (value === undefined || value === null) {
    return "";
  }
  let text: string;
  if (Array.isArray(value)) {
    text = value.join(",");
  } else if (isRecord(value)) {
    text = JSON.stringify(value);
  } else {
    text = coerceString(value);
  }
  return text.replaceAll("\t", " ").replaceAll("\r", " ").replaceAll("\n", " ");
};

const collectDirectoryFiles = (
  directory: string,
  predicate: (filePath: string) => boolean,
  files: string[]
): void => {
  for (const entry of sort(readdirSync(directory, { withFileTypes: true })).by({
    asc: true,
    comparer: (left: Dirent, right: Dirent) =>
      left.name.localeCompare(right.name)
  })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectDirectoryFiles(fullPath, predicate, files);
    } else if (entry.isFile() && predicate(fullPath)) {
      files.push(path.resolve(fullPath));
    }
  }
};

/**
 * Collects files matching a predicate in depth-first sorted order; the
 * returned paths are absolute.
 */
export const collectFiles = (
  root: string,
  predicate: (filePath: string) => boolean
): readonly string[] => {
  const files: string[] = [];
  collectDirectoryFiles(root, predicate, files);
  return files;
};

/**
 * Collects Markdown files under a directory recursively.
 */
export const collectMarkdownFiles = (root: string): readonly string[] =>
  collectFiles(root, (filePath) => filePath.endsWith(".md"));

/**
 * Collects files whose basename equals the given name, recursively.
 */
export const listByBasename = (
  root: string,
  basename: string
): readonly string[] =>
  collectFiles(root, (filePath) => path.basename(filePath) === basename);
