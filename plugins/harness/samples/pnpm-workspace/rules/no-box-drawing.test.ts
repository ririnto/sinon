import { applyFixes } from "markdownlint";
import { lint } from "markdownlint/sync";
import { expect, test } from "vitest";

import noBoxDrawing from "./no-box-drawing.ts";

test("reports the first box character and accepts an ASCII tree", () => {
  const markdown =
    "```text\n+-- root\n|   child\n\u{1F600} \u2500\u257F\n```\n";
  const { markdown: errors = [] } = lint({
    config: { default: false, "docs/no-box-drawing": true },
    customRules: [noBoxDrawing],
    strings: { markdown }
  });
  expect(errors).toMatchObject([
    {
      errorRange: [4, 1],
      fixInfo: null,
      lineNumber: 4,
      ruleNames: ["docs/no-box-drawing"]
    }
  ]);
  expect(applyFixes(markdown, errors)).toBe(markdown);
});
