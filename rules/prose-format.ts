import type { Rule, RuleParams } from "markdownlint";

import canonical from "../plugins/harness/tooling/pnpm/rules/prose-format.ts";

const configuredPaths = (params: RuleParams): readonly string[] | undefined => {
  const config: unknown = params.config;
  if (typeof config !== "object" || config === null || !("paths" in config)) {
    return undefined;
  }
  const paths: unknown = config.paths;
  return Array.isArray(paths)
    ? paths.filter((prefix): prefix is string => typeof prefix === "string")
    : undefined;
};

/**
 * Resolve a linted document name to a repository-root-relative path.
 *
 * @param params Markdownlint parameters for the document.
 * @returns The normalized path with forward slashes.
 */
const repositoryRelative = (params: RuleParams): string =>
  params.name
    .replaceAll("\\", "/")
    .replace(`${process.cwd().replaceAll("\\", "/")}/`, "");

const selected = (params: RuleParams): boolean => {
  const paths = configuredPaths(params);
  if (paths === undefined || paths.length === 0) {
    return true;
  }
  const name = repositoryRelative(params);
  return paths.some(
    (prefix) =>
      name.startsWith(`${prefix.replace(/\/+$/u, "")}/`) ||
      name === prefix.replace(/\/+$/u, "")
  );
};

/**
 * Apply the canonical sentence-per-line rule to configured document paths.
 */
const scopedProseFormat = {
  ...canonical,
  function: (params, onError) => {
    if (selected(params)) {
      canonical.function(params, onError);
    }
  }
} satisfies Rule;

export default scopedProseFormat;
