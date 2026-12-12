import type { ESTree, Context, Scope, Span } from "@oxlint/plugins";

type SourceRange = Pick<Span, "start" | "end">;

type FunctionNode =
  | (ESTree.Function & {
      readonly type: "FunctionDeclaration" | "FunctionExpression";
    })
  | ESTree.ArrowFunctionExpression;

export const isFunctionNode = (node: ESTree.Node): node is FunctionNode =>
  node.type === "FunctionDeclaration" ||
  node.type === "FunctionExpression" ||
  node.type === "ArrowFunctionExpression";

const registrations = new Set([
  "describe",
  "test",
  "it",
  "beforeEach",
  "afterEach",
  "beforeAll",
  "afterAll"
]);
const frameworks = new Set(["vitest", "@jest/globals", "bun:test"]);

const registrationCallee = (node: ESTree.Node) => {
  if (node.type === "CallExpression") {
    let { callee } = node;
    let vitestFor = false;
    if (
      callee.type === "CallExpression" &&
      callee.callee.type === "MemberExpression" &&
      !callee.callee.computed &&
      callee.callee.property.type === "Identifier" &&
      ["each", "for"].includes(callee.callee.property.name)
    ) {
      vitestFor = callee.callee.property.name === "for";
      callee = callee.callee.object;
    }
    while (
      callee.type === "MemberExpression" &&
      !callee.computed &&
      callee.property.type === "Identifier" &&
      ["only", "skip", "concurrent", "sequential"].includes(
        callee.property.name
      )
    ) {
      callee = callee.object;
    }
    return { callee, vitestFor };
  }
  return null;
};

const registration = (
  node: ESTree.Node,
  context: Context
): string | undefined => {
  const target = registrationCallee(node);
  if (target?.callee.type === "Identifier") {
    const { callee, vitestFor } = target;
    let scope: Scope | null = context.sourceCode.getScope(callee);
    while (scope) {
      const variable = scope.variables.find(({ name }) => name === callee.name);
      if (variable) {
        const definition =
          variable.defs.length === 1 ? variable.defs[0] : undefined;
        const specifier = definition?.node;
        const source = definition?.parent;
        if (
          definition?.type === "ImportBinding" &&
          specifier?.type === "ImportSpecifier" &&
          source?.type === "ImportDeclaration" &&
          frameworks.has(source.source.value) &&
          specifier.imported.type === "Identifier" &&
          registrations.has(specifier.imported.name) &&
          (!vitestFor ||
            (source.source.value === "vitest" &&
              ["describe", "it", "test"].includes(specifier.imported.name)))
        ) {
          return specifier.imported.name;
        }
        return undefined;
      }
      scope = scope.upper;
    }
  }
  return undefined;
};

export const siblingGaps = (
  node: ESTree.Node,
  context: Context
): SourceRange[] => {
  const { parent } = node;
  const call = parent?.parent;
  const suite =
    node.type === "BlockStatement" &&
    parent !== undefined &&
    parent !== null &&
    isFunctionNode(parent) &&
    call?.type === "CallExpression" &&
    call.arguments.includes(parent) &&
    registration(call, context) === "describe";
  const gaps: SourceRange[] = [];
  if (node.type === "Program" || (node.type === "BlockStatement" && suite)) {
    for (const [index, statement] of node.body.entries()) {
      const previous = node.body[index - 1];
      if (
        previous?.type === "ExpressionStatement" &&
        statement.type === "ExpressionStatement" &&
        registration(previous.expression, context) !== undefined &&
        registration(statement.expression, context) !== undefined
      ) {
        gaps.push({ end: statement.start, start: previous.end });
      }
    }
  }
  return gaps;
};
