import { lint } from "markdownlint/sync";
import { expect, test } from "vitest";

import bodyTitle from "./body-title.ts";

test.each([
  "Body text.",
  "```md\n# Example\n```",
  "> # Quoted heading",
  "Subtitle\n--------"
])("a document without a body H1 keeps its frontmatter title (%s)", (body) => {
  const { "input.md": errors = [] } = lint({
    config: { default: false, "docs/body-title": true },
    customRules: [bodyTitle],
    strings: {
      "input.md": `---\ntitle: Guide\n---\n\n${body}\n`
    }
  });
  expect(errors).toEqual([]);
});

test.each([
  ["title: Guide", "# Guide"],
  ['"title": Guide', "Guide\n====="]
])(
  "a document with a body H1 and a frontmatter title is reported",
  (title, body) => {
    const { "input.md": errors = [] } = lint({
      config: { default: false, "docs/body-title": true },
      customRules: [bodyTitle],
      strings: {
        "input.md": `---\n${title}\n---\n\n${body}\n\nBody text.\n`
      }
    });
    expect(errors).toMatchObject([
      {
        errorDetail: "Remove the frontmatter title and keep the body H1.",
        lineNumber: 1,
        ruleNames: ["docs/body-title"]
      }
    ]);
  }
);

test("a body H1 without a frontmatter title is accepted", () => {
  const { "input.md": errors = [] } = lint({
    config: { default: false, "docs/body-title": true },
    customRules: [bodyTitle],
    strings: { "input.md": "# Guide\n\nBody text.\n" }
  });
  expect(errors).toEqual([]);
});
