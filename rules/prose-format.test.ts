import { lint } from "markdownlint/sync";
import { expect, test } from "vitest";

import proseFormat from "./prose-format.ts";

const markdown = "# Title\n\nFirst sentence. Second sentence.\n";

const diagnosticCounts = (
  config: boolean | { readonly paths: readonly string[] },
  ...names: string[]
): Record<string, number> => {
  const results = lint({
    config: { default: false, "docs/prose-format": config },
    customRules: [proseFormat],
    strings: Object.fromEntries(names.map((name) => [name, markdown]))
  });
  return Object.fromEntries(
    names.map((name) => [name, results[name]?.length ?? 0])
  );
};

test("reports every document when no paths are configured", () => {
  expect(diagnosticCounts(true, "docs/a.md", "plugins/x/SKILL.md")).toEqual({
    "docs/a.md": 1,
    "plugins/x/SKILL.md": 1
  });
});

test("reports only configured document paths", () => {
  expect(
    diagnosticCounts({ paths: ["docs/"] }, "docs/a.md", "plugins/x/docs/b.md")
  ).toEqual({ "docs/a.md": 1, "plugins/x/docs/b.md": 0 });
});

test("normalizes absolute names passed by the command-line runner", () => {
  const absolute = `${process.cwd()}/docs/a.md`;
  expect(
    diagnosticCounts({ paths: ["docs"] }, absolute, "plugins/x/SKILL.md")
  ).toEqual({ [absolute]: 1, "plugins/x/SKILL.md": 0 });
});
