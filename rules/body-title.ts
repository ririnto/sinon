import type { Rule } from "markdownlint";
import { isMap, parseDocument } from "yaml";

/**
 * Diagnose duplicate document titles without interpreting code or quoted headings.
 */
const bodyTitle: Rule = {
  description: "Document titles belong in a body H1, not frontmatter",
  function: ({ frontMatterLines, parsers }, onError) => {
    if (
      frontMatterLines[0]?.trimEnd() === "---" &&
      parsers.micromark?.tokens.some(
        (token) =>
          (token.type === "atxHeading" && token.children[0]?.text === "#") ||
          (token.type === "setextHeading" &&
            token.children.some(
              (child) =>
                child.type === "setextHeadingLine" && child.text.startsWith("=")
            ))
      )
    ) {
      const end = frontMatterLines.findLastIndex(
        (line) => line.trimEnd() === "---"
      );
      const { contents, errors } = parseDocument(
        frontMatterLines.slice(1, end).join("\n")
      );
      if (errors.length === 0 && isMap(contents) && contents.has("title")) {
        onError({
          detail: "Remove the frontmatter title and keep the body H1.",
          frontMatter: true,
          lineNumber: 1
        });
      }
    }
  },
  names: ["docs/body-title"],
  parser: "micromark",
  tags: ["docs", "structure"]
};

/**
 * Provide the body-title Markdownlint rule.
 */
export default bodyTitle;
