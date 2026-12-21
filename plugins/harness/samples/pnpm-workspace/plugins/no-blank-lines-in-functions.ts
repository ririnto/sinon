import type { ESTree, Context, Plugin, Rule } from "@oxlint/plugins";

import { isFunctionNode, siblingGaps } from "./test-registrations.ts";
import type { SourceRange } from "./test-registrations.ts";

const containsOffset = (
  ranges: readonly SourceRange[],
  offset: number
): boolean => ranges.some(({ start, end }) => start <= offset && offset < end);

const noBlankLinesRule = {
  create(context: Context) {
    const checkedOffsets = new Set<number>();
    const registrationGaps: SourceRange[] = [];
    return {
      ":matches(ArrowFunctionExpression, FunctionDeclaration, FunctionExpression):exit"(
        node: ESTree.Node
      ) {
        if (isFunctionNode(node) && node.body?.type === "BlockStatement") {
          const { body } = node;
          const tokens = context.sourceCode.getTokens(body);
          const comments = context.sourceCode.getCommentsInside(body);
          const firstStatementIndex = body.body.findIndex(
            (element) =>
              !("directive" in element && typeof element.directive === "string")
          );
          const exemptionStart =
            firstStatementIndex > 0
              ? body.body[firstStatementIndex - 1]?.end
              : undefined;
          const exemptionEnd =
            firstStatementIndex > 0
              ? body.body[firstStatementIndex]?.start
              : undefined;
          const bodyText = context.sourceCode.text.slice(body.start, body.end);
          for (const { index } of bodyText.matchAll(
            /^[^\S\r\n\u2028\u2029]*$/gmu
          )) {
            if (
              index !== undefined &&
              (bodyText[index - 1] !== "\r" || bodyText[index] !== "\n")
            ) {
              const offset = body.start + index;
              if (!checkedOffsets.has(offset)) {
                checkedOffsets.add(offset);
                if (
                  !containsOffset(tokens, offset) &&
                  !containsOffset(comments, offset) &&
                  !(
                    exemptionStart !== undefined &&
                    exemptionEnd !== undefined &&
                    exemptionStart <= offset &&
                    offset < exemptionEnd
                  ) &&
                  !containsOffset(registrationGaps, offset)
                ) {
                  context.report({
                    loc: { start: context.sourceCode.getLocFromIndex(offset) },
                    messageId: "noBlankLines",
                    node
                  });
                }
              }
            }
          }
        }
      },
      BlockStatement: (node: ESTree.Node) => {
        registrationGaps.push(...siblingGaps(node, context));
      }
    };
  },
  meta: {
    docs: {
      description: "Disallow physical blank lines inside function bodies."
    },
    messages: {
      noBlankLines: "Remove blank lines from function bodies."
    },
    type: "problem"
  }
} satisfies Rule;

const plugin = {
  meta: { name: "style" },
  rules: { "no-blank-lines-in-functions": noBlankLinesRule }
} satisfies Plugin;

/**
 * Provide the native Oxlint plugin for function-body blank-line checks.
 */
export default plugin;
