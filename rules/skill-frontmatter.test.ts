import { lint } from "markdownlint/sync";
import { expect, test } from "vitest";

import skillFrontmatter from "./skill-frontmatter.ts";

const errors = (name: string, markdown: string) =>
  lint({
    config: { default: false, "docs/skill-frontmatter": true },
    customRules: [skillFrontmatter],
    strings: { [name]: markdown }
  })[name] ?? [];

test("packaged skills keep a valid YAML mapping", () => {
  expect(
    errors(
      "plugins/java/skills/java-test/SKILL.md",
      "---\nname: java-test\ndescription: Checks Java tests.\n---\n\n# Java Test\n"
    )
  ).toEqual([]);
});

test.each([
  ["plugins/java/skills/java-test/SKILL.md", "# Missing frontmatter\n"],
  [
    ".claude/skills/formal-verification/SKILL.md",
    "# Missing frontmatter\n"
  ],
  [
    "plugins/java/skills/java-test/SKILL.md",
    "---\nname: [unterminated\n---\n"
  ]
])("rejects invalid skill frontmatter in %s", (name, markdown) => {
  expect(errors(name, markdown).length).toBeGreaterThan(0);
});

test("leaves ordinary Markdown alone", () => {
  expect(errors("README.md", "# Title\n")).toEqual([]);
});
