import type {
  ESTree,
  Comment,
  Context,
  Plugin,
  Rule,
  SourceCode
} from "@oxlint/plugins";

/**
 * Extract a printable name from an identifier, literal, or qualified name node.
 *
 * @param value - Candidate AST node or nullish value.
 * @returns The printable name, or undefined when the node carries none.
 */
const nameOf = (value: unknown): string | undefined => {
  let name: string | undefined;
  if (typeof value === "object" && value !== null) {
    if ("name" in value && typeof value.name === "string") {
      ({ name } = value);
    } else if (
      "value" in value &&
      (typeof value.value === "string" ||
        typeof value.value === "number" ||
        typeof value.value === "boolean" ||
        typeof value.value === "bigint")
    ) {
      name = String(value.value);
    } else if ("left" in value && "right" in value) {
      const left = nameOf(value.left);
      const right = nameOf(value.right);
      name =
        left !== undefined && right !== undefined
          ? `${left}.${right}`
          : undefined;
    }
  }
  return name;
};

/**
 * Extract the display name for a declaration, method, or property node.
 *
 * @param node - Declaration, method, or property node to name for diagnostics.
 * @returns The declared name or "[anonymous]" when no stable name exists.
 */
const nodeName = (node: ESTree.Node): string =>
  nameOf("id" in node ? node.id : undefined) ??
  nameOf("key" in node ? node.key : undefined) ??
  "[anonymous]";

/**
 * Narrow a class element to public members whose TSDoc is checked.
 *
 * @param element - Class body element to inspect.
 * @returns True for non-constructor public methods, including abstract ones,
 *   and for public properties initialized with a function.
 */
const isPublicClassElement = (
  element: ESTree.ClassElement
): element is ESTree.MethodDefinition | ESTree.PropertyDefinition =>
  (element.type === "MethodDefinition" ||
    element.type === "TSAbstractMethodDefinition" ||
    ((element.type === "PropertyDefinition" ||
      element.type === "TSAbstractPropertyDefinition") &&
      (element.value?.type === "ArrowFunctionExpression" ||
        element.value?.type === "FunctionExpression"))) &&
  !("kind" in element && element.kind === "constructor") &&
  element.key.type !== "PrivateIdentifier" &&
  element.accessibility !== "private" &&
  element.accessibility !== "protected";

/**
 * Diagnostic labels for exported declaration node types.
 */
const declarationKinds: Readonly<Record<string, string>> = {
  ClassDeclaration: "class",
  FunctionDeclaration: "function",
  TSDeclareFunction: "function",
  TSEnumDeclaration: "enum",
  TSImportEqualsDeclaration: "import alias",
  TSInterfaceDeclaration: "interface",
  TSModuleDeclaration: "namespace",
  TSTypeAliasDeclaration: "type alias",
  VariableDeclaration: "variable"
};

/**
 * Narrow an AST node to a class declaration.
 *
 * @param node - AST node to inspect.
 * @returns True when the node is a class declaration.
 */
const isClassDeclaration = (
  node: ESTree.Node
): node is ESTree.Class & { type: "ClassDeclaration" } =>
  node.type === "ClassDeclaration";

/**
 * Extract the display name for the first declarator in a variable declaration.
 *
 * @param node - Variable declaration node to inspect.
 * @returns The first binding identifier name, or a generic declaration label.
 */
const variableName = (node: ESTree.VariableDeclaration): string =>
  nameOf(node.declarations[0]?.id) ?? "variable declaration";

interface ValidationState {
  readonly context: Context;
  readonly sourceCode: SourceCode;
  readonly checkedClasses: WeakSet<ESTree.Class>;
  readonly checkedDeclarations: WeakSet<ESTree.Node>;
  readonly checkedVariableDeclarators: WeakSet<ESTree.VariableDeclarator>;
  readonly checkedVariableComments: WeakSet<ESTree.Node>;
}

const tsdocComments = (sourceCode: SourceCode, node: ESTree.Node): Comment[] =>
  [
    ...sourceCode.getCommentsBefore(node),
    ...(node.parent?.type.startsWith("Export") === true
      ? sourceCode.getCommentsBefore(node.parent)
      : [])
  ].filter(
    (comment) => comment.type === "Block" && comment.value.startsWith("*")
  );

const report = (
  { context, sourceCode }: ValidationState,
  node: ESTree.Node,
  kind: string,
  name: string
): void => {
  if (
    tsdocComments(sourceCode, node).some(
      (comment) =>
        !/^\*[ \t]*\r?\n[\s\S]*\r?\n[ \t]*$/u.test(comment.value) ||
        !/^[ \t]*$/u.test(
          sourceCode.text.slice(
            sourceCode.text.lastIndexOf("\n", comment.start - 1) + 1,
            comment.start
          )
        ) ||
        !/^[ \t\r]*$/u.test(
          sourceCode.text.slice(comment.end).split("\n", 1)[0] ?? ""
        )
    )
  ) {
    context.report({
      data: { kind, name },
      messageId: "multilineTsdoc",
      node
    });
  }
};

const validateClassMembers = (
  state: ValidationState,
  node: ESTree.Class
): void => {
  const { checkedClasses } = state;
  if (!checkedClasses.has(node)) {
    checkedClasses.add(node);
    for (const element of node.body.body) {
      if (isPublicClassElement(element)) {
        report(
          state,
          element,
          element.type.endsWith("PropertyDefinition") ? "property" : "method",
          nodeName(element)
        );
      }
    }
  }
};

const validateExportedDeclaration = (
  state: ValidationState,
  node: ESTree.Node | null | undefined,
  exportNode?: ESTree.Node
): void => {
  const { checkedDeclarations, sourceCode } = state;
  if (node && !checkedDeclarations.has(node)) {
    checkedDeclarations.add(node);
    const kind = declarationKinds[node.type];
    const documentationNode =
      tsdocComments(sourceCode, node).length > 0 ? node : (exportNode ?? node);
    if (isClassDeclaration(node)) {
      report(state, documentationNode, "class", nodeName(node));
      validateClassMembers(state, node);
    } else if (kind !== undefined) {
      report(
        state,
        documentationNode,
        kind,
        node.type === "VariableDeclaration"
          ? variableName(node)
          : nodeName(node)
      );
      if (node.type === "VariableDeclaration") {
        for (const declaration of node.declarations) {
          if (declaration.init?.type === "ClassExpression") {
            validateClassMembers(state, declaration.init);
          }
        }
      }
    }
  }
};

const validateLocalVariable = (
  state: ValidationState,
  declaration: ESTree.VariableDeclaration,
  node: ESTree.Node,
  name: string
): void => {
  const {
    checkedDeclarations,
    checkedVariableComments,
    checkedVariableDeclarators,
    sourceCode
  } = state;
  for (const declarator of declaration.declarations) {
    if (declarator.id.type === "Identifier" && declarator.id.name === name) {
      if (
        !checkedDeclarations.has(declaration) &&
        !checkedVariableDeclarators.has(declarator)
      ) {
        checkedVariableDeclarators.add(declarator);
        const documentationNode =
          tsdocComments(sourceCode, declaration).length > 0
            ? declaration
            : node;
        if (
          !checkedVariableComments.has(documentationNode) &&
          tsdocComments(sourceCode, documentationNode).length > 0
        ) {
          checkedVariableComments.add(documentationNode);
          report(state, documentationNode, "variable", name);
        }
      }
      if (declarator.init?.type === "ClassExpression") {
        validateClassMembers(state, declarator.init);
      }
    }
  }
};

const validateLocalDeclaration = (
  state: ValidationState,
  node: ESTree.Node,
  name: string | undefined
): void => {
  const scope = node.parent;
  if (
    name !== undefined &&
    scope &&
    "body" in scope &&
    Array.isArray(scope.body)
  ) {
    for (const statement of scope.body) {
      const declaration =
        statement.type === "ExportNamedDeclaration"
          ? statement.declaration
          : statement;
      if (
        declaration &&
        "id" in declaration &&
        nameOf(declaration.id) === name
      ) {
        validateExportedDeclaration(state, declaration, node);
      } else if (declaration?.type === "VariableDeclaration") {
        validateLocalVariable(state, declaration, node, name);
      }
    }
  }
};

/**
 * Check TSDoc on exported TypeScript public API declarations.
 */
const multilineExportTsdocRule = {
  create(context: Context) {
    const state: ValidationState = {
      context,
      sourceCode: context.sourceCode,
      checkedClasses: new WeakSet(),
      checkedDeclarations: new WeakSet(),
      checkedVariableDeclarators: new WeakSet(),
      checkedVariableComments: new WeakSet()
    };
    return /\.(?:[cm]?ts|tsx)$/u.test(context.filename)
      ? {
          ExportDefaultDeclaration(node: ESTree.ExportDefaultDeclaration) {
            if (node.declaration.type in declarationKinds) {
              validateExportedDeclaration(state, node.declaration);
            } else if (node.declaration.type === "Identifier") {
              validateLocalDeclaration(state, node, node.declaration.name);
            }
          },
          ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
            if (node.declaration) {
              validateExportedDeclaration(state, node.declaration);
            } else if (!node.source) {
              for (const specifier of node.specifiers) {
                validateLocalDeclaration(state, node, nameOf(specifier.local));
              }
            }
          },
          TSExportAssignment(node: ESTree.TSExportAssignment) {
            if (node.expression.type === "Identifier") {
              validateLocalDeclaration(state, node, node.expression.name);
            }
          }
        }
      : {};
  },
  meta: {
    docs: {
      description: "Check TSDoc delimiter lines on exported TypeScript APIs."
    },
    messages: {
      multilineTsdoc:
        'Use multiline TSDoc with opening and closing delimiters on separate lines for exported public API {{kind}} "{{name}}".'
    },
    type: "suggestion"
  }
} satisfies Rule;

/**
 * Oxlint JS plugin exporting custom TSDoc rules.
 */
const plugin = {
  meta: { name: "tsdoc" },
  rules: {
    "multiline-export-tsdoc": multilineExportTsdocRule
  }
} satisfies Plugin;

/**
 * Provide the native rule for exported TypeScript API documentation.
 */
export default plugin;
