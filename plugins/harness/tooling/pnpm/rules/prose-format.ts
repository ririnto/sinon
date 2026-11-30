import type { MicromarkToken, Rule } from "markdownlint";

const proseContainers = new Set([
  "paragraph",
  "atxHeadingText",
  "setextHeadingText",
  "tableHeader",
  "tableData"
]);
const literalInlines = new Set([
  "codeText",
  "literalAutolink",
  "autolink",
  "link",
  "image",
  "htmlText",
  "characterReference",
  "characterEscape"
]);

const maskLiteral = (
  lines: Map<number, string>,
  literal: MicromarkToken,
  source: readonly string[]
): void => {
  for (
    let lineNumber = literal.startLine;
    lineNumber <= literal.endLine;
    lineNumber += 1
  ) {
    const line = lines.get(lineNumber) ?? source[lineNumber - 1] ?? "";
    const start =
      lineNumber === literal.startLine ? literal.startColumn - 1 : 0;
    const end =
      lineNumber === literal.endLine ? literal.endColumn - 1 : line.length;
    lines.set(
      lineNumber,
      `${line.slice(0, start)}${"x".repeat(end - start)}${line.slice(end)}`
    );
  }
};

/**
 * Check sentence joins in Markdown prose without editing the source.
 * Adapted from Workgraph. See prose-format.LICENSE for its license.
 */
export default {
  description: "Prose sentences must be separated by source lines",
  function: (params, onError) => {
    const pending = [...(params.parsers.micromark?.tokens ?? [])];
    for (
      let token = pending.pop();
      token !== undefined;
      token = pending.pop()
    ) {
      if (proseContainers.has(token.type)) {
        const lines = new Map<number, string>();
        const inline = [...token.children];
        for (
          let child = inline.pop();
          child !== undefined;
          child = inline.pop()
        ) {
          if (child.type === "data") {
            lines.set(
              child.startLine,
              lines.get(child.startLine) ??
                params.lines[child.startLine - 1] ??
                ""
            );
          } else if (literalInlines.has(child.type)) {
            maskLiteral(lines, child, params.lines);
          } else {
            for (const descendant of child.children) {
              inline.push(descendant);
            }
          }
        }
        for (const [lineNumber, source] of lines) {
          const line = source.slice(
            lineNumber === token.startLine ? token.startColumn - 1 : 0,
            lineNumber === token.endLine ? token.endColumn - 1 : undefined
          );
          if (
            /[.!?]["')\]]*\s+(?:[A-Z][a-z]+\s+[a-z]|[A-Z][a-z]+[.!?])/u.test(
              line
            )
          ) {
            onError({
              detail: "Put each sentence on its own source line.",
              lineNumber
            });
          }
          if (
            /;\s+(?:(?:however|therefore),?\s+|(?!(?:and|or)\s+[a-z]+\s*[.!?]?$)[a-z]+\s+[a-z])/iu.test(
              line
            )
          ) {
            onError({
              detail: "Do not join prose with semicolons.",
              lineNumber
            });
          }
        }
      } else {
        for (const child of token.children) {
          pending.push(child);
        }
      }
    }
  },
  names: ["docs/prose-format"],
  parser: "micromark",
  tags: ["docs"]
} satisfies Rule;
