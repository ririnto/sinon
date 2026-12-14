import type { ESTree, Comment, Context, Plugin, Rule } from "@oxlint/plugins";

import { isFunctionNode } from "./test-registrations.ts";

/**
 * Recognized tool directive comments that must stay inline with the code they control.
 */
const toolDirectivePattern =
  /^\s*(?:@ts-(?:check|expect-error|ignore|nocheck)|(?:eslint|oxlint)-(?:disable(?:-line|-next-line)?|enable)|(?:oxfmt|prettier)-ignore|(?:c8|istanbul|v8) ignore)(?![\w-])/u;

const noInlineCommentsRule = {
  create(context: Context) {
    const documentation = new Set<number>();
    const reportedOffsets = new Set<number>();
    return {
      ":matches(ArrowFunctionExpression, FunctionDeclaration, FunctionExpression, Program):exit"(
        node: ESTree.Node
      ) {
        let comments: readonly Comment[];
        if (node.type === "Program") {
          comments = context.sourceCode.getAllComments();
        } else if (
          isFunctionNode(node) &&
          node.body?.type === "BlockStatement"
        ) {
          comments = context.sourceCode.getCommentsInside(node.body);
        } else {
          return;
        }
        for (const { start, type, value } of comments) {
          if (
            type !== "Shebang" &&
            !documentation.has(start) &&
            !toolDirectivePattern.test(value) &&
            !/^\s*(?:[#@]__(?:PURE|NO_SIDE_EFFECTS)__|[#@]\s*source(?:Mapping)?URL=|@vite-ignore\b|webpack[A-Z]\w*\s*:|\/\s*<(?:reference|amd-module|amd-dependency)\b)/u.test(
              value
            ) &&
            !/^\s*!?\s*\*?\s*(?:@license\b|@preserve\b|SPDX-License-Identifier:|\bcopyright\b)/iu.test(
              value
            ) &&
            !reportedOffsets.has(start)
          ) {
            reportedOffsets.add(start);
            context.report({ messageId: "noInlineComments", node });
          }
        }
      },
      "FunctionDeclaration, VariableDeclaration, ClassDeclaration, MethodDefinition, PropertyDefinition, Property, TSInterfaceDeclaration, TSTypeAliasDeclaration, TSEnumDeclaration, TSDeclareFunction, TSMethodSignature, TSPropertySignature, ExportNamedDeclaration, ExportDefaultDeclaration":
        (node: ESTree.Node): void => {
          let boundary = node.start;
          const comments = context.sourceCode.getCommentsBefore(node);
          for (let index = comments.length - 1; index >= 0; index -= 1) {
            const comment = comments[index];
            if (
              comment !== undefined &&
              comment.type === "Block" &&
              comment.value.startsWith("*") &&
              context.sourceCode.text.slice(comment.end, boundary).trim() === ""
            ) {
              documentation.add(comment.start);
              boundary = comment.start;
            }
          }
        }
    };
  },
  meta: {
    docs: {
      description:
        "Allow declaration documentation and required directive or license comments."
    },
    messages: {
      noInlineComments:
        "Use declaration documentation instead of explanatory comments."
    },
    type: "problem"
  }
} satisfies Rule;

const plugin = {
  meta: { name: "style" },
  rules: { "no-inline-comments-in-functions": noInlineCommentsRule }
} satisfies Plugin;

/**
 * Provide the native Oxlint plugin for inline-comment checks.
 */
export default plugin;
