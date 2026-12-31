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
  [".claude/skills/formal-verification/SKILL.md", "# Missing frontmatter\n"],
  ["plugins/java/skills/java-test/SKILL.md", "---\nname: [unterminated\n---\n"]
])("rejects invalid skill frontmatter in %s", (name, markdown) => {
  expect(errors(name, markdown).length).toBeGreaterThan(0);
});

test.each([
  ["example", "description: Useful", "name"],
  ["example", "name: different\ndescription: Useful", "name"],
  ["bad--name", "name: bad--name\ndescription: Useful", "name"],
  ["example", "name: example", "description"],
  ["example", 'name: example\ndescription: " "', "description"],
  ["example", `name: example\ndescription: ${"a".repeat(1025)}`, "description"]
])(
  "rejects unusable discovery metadata in %s (case %#)",
  (directory, fields, field) => {
    expect(
      errors(`.claude/skills/${directory}/SKILL.md`, `---\n${fields}\n---\n`)
        .map(({ errorDetail }) => errorDetail)
        .join("\n")
    ).toContain(field);
  }
);

test("accepts a Unicode name and a description aliased to a scalar", () => {
  expect(
    errors(
      "plugins/example/skills/도구/SKILL.md",
      `---\nmetadata:\n  field: &key name\n  summary: &summary ${"😀".repeat(1024)}\n? *key\n: 도구\ndescription: *summary\n---\n`
    )
  ).toEqual([]);
});

test.each([
  "description: Useful\n&field name: wrong\n*field : example",
  "name: example\n&field description: ''\n*field : Useful"
])(
  "rejects a duplicate skill field supplied by an alias (case %#)",
  (fields) => {
    expect(
      errors(".claude/skills/example/SKILL.md", `---\n${fields}\n---\n`)
    ).toMatchObject([
      { errorDetail: "Map keys must be unique", lineNumber: 4 }
    ]);
  }
);

test("leaves ordinary Markdown alone", () => {
  expect(errors("README.md", "# Title\n")).toEqual([]);
});

test.each(["[]", "{1: label}", "{count: 2}", "{reference: {url: example}}"])(
  "rejects non-string skill metadata %s",
  (metadata) => {
    expect(
      errors(
        "plugins/demo/skills/demo/SKILL.md",
        `---\nname: demo\ndescription: Example\nmetadata: ${metadata}\n---\n`
      )
    ).toMatchObject([{ lineNumber: 4 }]);
  }
);
