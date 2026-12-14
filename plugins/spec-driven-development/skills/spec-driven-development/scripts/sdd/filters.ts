import { optionList } from "./args.js";
import { fail } from "./infrastructure.js";
import type { FilterBuildResult, FilterRule, ParsedArgs } from "./shared.js";

/**
 * Converts command-line filter and tag options into filter rules; the
 * discriminated result carries the first rule that fails to parse.
 */
export const buildFilters = (args: ParsedArgs): FilterBuildResult => {
  const filters: FilterRule[] = [];
  for (const rule of [
    ...optionList(args, "filter"),
    ...optionList(args, "tag").map((tag) => `tag=${tag}`)
  ]) {
    const separator = rule.indexOf("=");
    const key = separator === -1 ? "" : rule.slice(0, separator).trim();
    const values: readonly string[] =
      separator === -1
        ? []
        : rule
            .slice(separator + 1)
            .split(",")
            .map((value) => value.trim())
            .filter((value) => value.length > 0);
    if (!key || values.length === 0) {
      const message = `Invalid filter: ${rule}`;
      fail(`FAIL: ${message}`);
      return { kind: "error", message };
    }
    filters.push([key === "tags" ? "tag" : key, values]);
  }
  return { filters, kind: "filters" };
};
