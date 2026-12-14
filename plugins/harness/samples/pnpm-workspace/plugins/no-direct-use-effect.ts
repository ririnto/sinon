import type {
  ESTree,
  Context,
  Definition,
  Plugin,
  Rule
} from "@oxlint/plugins";

interface Origin {
  readonly node: ESTree.Node | null | undefined;
  readonly expected: "hook" | "react" | "namespace";
}

const nameOf = (node: ESTree.Node): string | undefined => {
  if (node.type === "Identifier") {
    return node.name;
  }
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  return undefined;
};

const definitionsFor = (
  node: ESTree.Node,
  context: Context
): Definition[] | undefined =>
  context.sourceCode
    .getScope(node)
    .references.find(({ identifier }) => identifier === node)
    ?.resolved?.defs.filter(
      ({ node: declaration }) =>
        declaration.type !== "TSTypeAliasDeclaration" &&
        declaration.type !== "TSInterfaceDeclaration"
    );

const propertyOrigin = (
  key: ESTree.Node,
  expected: Origin["expected"],
  node: Origin["node"]
): Origin | false => {
  if (expected === "hook" && nameOf(key) === "useEffect") {
    return { expected: "react", node };
  }
  if (expected === "react" && nameOf(key) === "default") {
    return { expected: "namespace", node };
  }
  return false;
};

const matchesImport = (
  binding: Definition,
  expected: Origin["expected"]
): boolean => {
  const { node, parent } = binding;
  if (
    parent?.type !== "ImportDeclaration" ||
    parent.source.value !== "react" ||
    parent.importKind === "type"
  ) {
    return false;
  }
  if (node.type === "ImportNamespaceSpecifier") {
    return expected === "react" || expected === "namespace";
  }
  return node.type === "ImportSpecifier"
    ? node.importKind !== "type" &&
        ((expected === "hook" && nameOf(node.imported) === "useEffect") ||
          (expected === "react" && nameOf(node.imported) === "default"))
    : expected === "react" && node.type === "ImportDefaultSpecifier";
};

const variableOrigin = (
  binding: Definition,
  name: string,
  expected: Origin["expected"]
): Origin | false => {
  const { node, parent } = binding;
  if (
    binding.type !== "Variable" ||
    parent?.type !== "VariableDeclaration" ||
    parent.kind !== "const" ||
    node.type !== "VariableDeclarator"
  ) {
    return false;
  }
  if (node.id.type === "Identifier") {
    return { expected, node: node.init };
  }
  if (node.id.type === "ObjectPattern") {
    const property = node.id.properties.find(
      (candidate) =>
        candidate.type === "Property" &&
        candidate.value.type === "Identifier" &&
        candidate.value.name === name
    );
    if (
      property?.type === "Property" &&
      (!property.computed || property.key.type === "Literal")
    ) {
      return propertyOrigin(property.key, expected, node.init);
    }
  }
  return false;
};

const bindingOrigin = (
  node: Extract<ESTree.Node, { type: "Identifier" }>,
  expected: Origin["expected"],
  context: Context
): Origin | boolean => {
  const definition = definitionsFor(node, context);
  const binding = definition?.length === 1 ? definition[0] : undefined;
  if (!binding) {
    return false;
  }
  return binding.type === "ImportBinding"
    ? matchesImport(binding, expected)
    : variableOrigin(binding, node.name, expected);
};

const isCommonJsNamespace = (node: ESTree.Node, context: Context): boolean =>
  node.type === "CallExpression" &&
  node.callee.type === "Identifier" &&
  node.callee.name === "require" &&
  (definitionsFor(node.callee, context)?.length ?? 0) === 0 &&
  node.arguments.length === 1 &&
  node.arguments[0]?.type === "Literal" &&
  node.arguments[0].value === "react";

const isReactEffect = (callee: ESTree.Node, context: Context): boolean => {
  let current: ESTree.Node | null | undefined = callee;
  let expected: Origin["expected"] = "hook";
  const visited = new Set<ESTree.Node>();
  while (current && !visited.has(current)) {
    visited.add(current);
    if (
      current.type === "ChainExpression" ||
      current.type === "TSAsExpression" ||
      current.type === "TSTypeAssertion" ||
      current.type === "TSNonNullExpression" ||
      current.type === "TSSatisfiesExpression"
    ) {
      current = current.expression;
    } else if (current.type === "SequenceExpression") {
      current = current.expressions.at(-1);
    } else if (
      current.type === "MemberExpression" &&
      (!current.computed || current.property.type === "Literal")
    ) {
      const origin = propertyOrigin(current.property, expected, current.object);
      if (origin === false) {
        return false;
      }
      ({ node: current, expected } = origin);
    } else if (current.type === "Identifier") {
      const origin = bindingOrigin(current, expected, context);
      if (typeof origin === "boolean") {
        return origin;
      }
      ({ node: current, expected } = origin);
    } else {
      return expected === "react" && isCommonJsNamespace(current, context);
    }
  }
  return false;
};

const noDirectUseEffectRule = {
  create(context: Context) {
    return {
      CallExpression(node: ESTree.CallExpression) {
        if (isReactEffect(node.callee, context)) {
          context.report({ messageId: "noDirectUseEffect", node: node.callee });
        }
      }
    };
  },
  meta: {
    docs: {
      description:
        "Disallow direct calls to React's useEffect and require framework-provided effect hooks."
    },
    messages: {
      noDirectUseEffect:
        "Call a framework-provided effect hook instead of React's 'useEffect'."
    },
    type: "problem"
  }
} satisfies Rule;

/**
 * Diagnose source-proven React useEffect calls without rewriting lifecycle behavior.
 */
export default {
  meta: { name: "react-effects" },
  rules: { "no-direct-use-effect": noDirectUseEffectRule }
} satisfies Plugin;
