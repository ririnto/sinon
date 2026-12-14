import type { ESTree, Context, Span } from "@oxlint/plugins";

/**
 * Source ranges include the start offset and exclude the end offset.
 */
export type SourceRange = Pick<Span, "start" | "end">;

type FunctionNode =
  | (ESTree.Function & {
      readonly type: "FunctionDeclaration" | "FunctionExpression";
    })
  | ESTree.ArrowFunctionExpression;

export const isFunctionNode = (node: ESTree.Node): node is FunctionNode =>
  node.type === "FunctionDeclaration" ||
  node.type === "FunctionExpression" ||
  node.type === "ArrowFunctionExpression";

const isWrapper = (node: ESTree.Node) =>
  node.type === "ChainExpression" ||
  node.type === "TSAsExpression" ||
  node.type === "TSNonNullExpression" ||
  node.type === "TSSatisfiesExpression" ||
  node.type === "TSTypeAssertion" ||
  node.type === "TSInstantiationExpression";

const unwrap = (node: ESTree.Node): ESTree.Node => {
  let current = node;
  while (isWrapper(current)) {
    current = current.expression;
  }
  return current;
};

const bindingOrigin = (node: ESTree.Node, context: Context) => {
  const definitions = context.sourceCode
    .getScope(node)
    .references.find(({ identifier }) => identifier === node)
    ?.resolved?.defs.filter(
      ({ node: declaration }) =>
        declaration.type !== "TSTypeAliasDeclaration" &&
        declaration.type !== "TSInterfaceDeclaration"
    );
  const binding = definitions?.length === 1 ? definitions[0] : undefined;
  if (
    binding?.parent?.type === "ImportDeclaration" &&
    binding.parent.importKind !== "type"
  ) {
    const { node: specifier, parent } = binding;
    if (specifier.type === "ImportDefaultSpecifier") {
      return { name: "default", source: parent.source.value };
    }
    if (
      specifier.type === "ImportSpecifier" &&
      specifier.importKind !== "type"
    ) {
      const { imported } = specifier;
      return {
        name: imported.type === "Identifier" ? imported.name : imported.value,
        source: parent.source.value
      };
    }
  } else if (
    binding?.parent?.type === "VariableDeclaration" &&
    binding.parent.kind === "const" &&
    binding.node.type === "VariableDeclarator" &&
    binding.node.id.type === "Identifier" &&
    binding.node.init
  ) {
    return { alias: binding.node.init };
  }
  return null;
};

const sharedRunner = {
  factories: ["each"],
  hooks: ["beforeEach", "afterEach", "beforeAll", "afterAll"],
  modifiers: ["only", "skip", "concurrent", "sequential"],
  registrations: ["test", "it", "describe"]
};

const runners = new Map([
  ["@jest/globals", sharedRunner],
  ["bun:test", sharedRunner],
  [
    "vitest",
    {
      factories: ["each", "for"],
      hooks: [...sharedRunner.hooks, "aroundAll", "aroundEach"],
      modifiers: [...sharedRunner.modifiers, "todo"],
      registrations: [...sharedRunner.registrations, "suite"]
    }
  ],
  [
    "node:test",
    {
      factories: [],
      hooks: ["before", "after", "beforeEach", "afterEach"],
      modifiers: ["only", "skip", "todo", "expectFailure"],
      registrations: [...sharedRunner.registrations, "default", "suite"]
    }
  ]
]);

/**
 * Read a registration from its outermost call back to its imported binding.
 * A data factory comes first in this order and a condition comes last.
 */
interface Step {
  readonly name: string;
  readonly type:
    | "MemberExpression"
    | "CallExpression"
    | "TaggedTemplateExpression";
}

const registrationName = (
  source: string,
  name: string,
  steps: readonly Step[]
): string | undefined => {
  const runner = runners.get(source);
  if (!runner) {
    return undefined;
  }
  if (runner.hooks.includes(name)) {
    return steps.length === 0 ? name : undefined;
  }
  if (
    !runner.registrations.includes(name) ||
    (source === "node:test" && steps.length > 1)
  ) {
    return undefined;
  }
  const vitest = source === "vitest";
  const suite = name === "describe" || name === "suite";
  return steps.every((step, index) => {
    if (step.type === "MemberExpression") {
      return (
        runner.modifiers.includes(step.name) ||
        (vitest && step.name === (suite ? "shuffle" : "fails"))
      );
    }
    if (
      step.type === "CallExpression" &&
      vitest &&
      ["skipIf", "runIf"].includes(step.name)
    ) {
      return index === steps.length - 1;
    }
    return (
      index === 0 &&
      (step.type === "CallExpression" || vitest) &&
      runner.factories.includes(step.name)
    );
  })
    ? name
    : undefined;
};

const registration = (
  node: ESTree.Node,
  context: Context
): string | undefined => {
  const expression = unwrap(node);
  const call =
    expression.type === "AwaitExpression"
      ? unwrap(expression.argument)
      : expression;
  if (call.type !== "CallExpression") {
    return undefined;
  }
  let callee = unwrap(call.callee);
  const steps: Step[] = [];
  const visited = new Set<ESTree.Node>();
  while (!visited.has(callee)) {
    visited.add(callee);
    if (callee.type === "Identifier") {
      const origin = bindingOrigin(callee, context);
      if (!origin) {
        return undefined;
      }
      if (origin.alias) {
        callee = unwrap(origin.alias);
      } else {
        return registrationName(origin.source, origin.name, steps);
      }
    } else if (
      callee.type === "CallExpression" ||
      callee.type === "TaggedTemplateExpression" ||
      callee.type === "MemberExpression"
    ) {
      let member: ESTree.Node = callee;
      if (callee.type === "CallExpression") {
        member = unwrap(callee.callee);
      } else if (callee.type === "TaggedTemplateExpression") {
        member = unwrap(callee.tag);
      }
      if (
        member.type !== "MemberExpression" ||
        member.computed ||
        member.property.type !== "Identifier"
      ) {
        return undefined;
      }
      steps.push({ name: member.property.name, type: callee.type });
      callee = unwrap(member.object);
    } else {
      return undefined;
    }
  }
  return undefined;
};

export const siblingGaps = (
  node: ESTree.Node,
  context: Context
): SourceRange[] => {
  if (node.type === "BlockStatement") {
    let callback = node.parent;
    if (!isFunctionNode(callback)) {
      return [];
    }
    while (isWrapper(callback.parent)) {
      callback = callback.parent;
    }
    const call = callback.parent;
    if (
      call?.type !== "CallExpression" ||
      !call.arguments.some((argument) => argument === callback)
    ) {
      return [];
    }
    const suite = registration(call, context);
    if (suite !== "describe" && suite !== "suite") {
      return [];
    }
  } else if (node.type !== "Program") {
    return [];
  }
  const gaps: SourceRange[] = [];
  let previousEnd: number | undefined;
  for (const statement of node.body) {
    if (
      statement.type === "ExpressionStatement" &&
      registration(statement.expression, context) !== undefined
    ) {
      if (previousEnd !== undefined) {
        gaps.push({ end: statement.start, start: previousEnd });
      }
      previousEnd = statement.end;
    } else {
      previousEnd = undefined;
    }
  }
  return gaps;
};
