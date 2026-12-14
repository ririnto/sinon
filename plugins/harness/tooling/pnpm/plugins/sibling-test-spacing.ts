import type { ESTree, Context, Plugin, Rule } from "@oxlint/plugins";

import { siblingGaps } from "./test-registrations.ts";

const siblingTestSpacingRule = {
  create(context: Context) {
    return {
      ":matches(BlockStatement, Program)"(node: ESTree.Node) {
        for (const { start, end } of siblingGaps(node, context)) {
          const gap = context.sourceCode.text.slice(start, end);
          if (
            /^\s*$/u.test(gap) &&
            gap.split(/\r\n|[\n\r\u2028\u2029]/u).length !== 3
          ) {
            context.report({
              loc: { start: context.sourceCode.getLocFromIndex(end) },
              messageId: "siblingSpacing",
              node
            });
          }
        }
      }
    };
  },
  meta: {
    docs: {
      description:
        "Require one blank line between proven sibling test registrations."
    },
    messages: {
      siblingSpacing:
        "Separate sibling tests and lifecycle registrations with one blank line."
    },
    type: "problem"
  }
} satisfies Rule;

const plugin = {
  meta: { name: "style" },
  rules: { "sibling-test-spacing": siblingTestSpacingRule }
} satisfies Plugin;

/**
 * Provide the native Oxlint plugin for test-registration spacing checks.
 */
export default plugin;
