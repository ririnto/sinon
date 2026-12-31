import path from "node:path";

import type { Rule } from "markdownlint";
import {
  isAlias,
  isMap,
  isNode,
  isScalar,
  LineCounter,
  parseDocument,
  visit
} from "yaml";
import type { Document, Node } from "yaml";

const scalar = (node: unknown, document: Document): unknown => {
  const value = isAlias(node) ? node.resolve(document) : node;
  return isScalar(value) ? value.value : undefined;
};

const validName = (value: unknown, relative: string): boolean => {
  const normalized = typeof value === "string" ? value.normalize("NFKC") : "";
  return (
    normalized === path.basename(path.dirname(relative)).normalize("NFKC") &&
    normalized === normalized.toLowerCase() &&
    /^.{1,64}$/su.test(normalized) &&
    /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(normalized)
  );
};

const validMetadata = (value: unknown, document: Document): boolean => {
  const metadata = isAlias(value) ? value.resolve(document) : value;
  return (
    isMap(metadata) &&
    metadata.items.every(
      ({ key, value: entry }) =>
        typeof scalar(key, document) === "string" &&
        typeof scalar(entry, document) === "string"
    )
  );
};

const nodeLine = (node: Node, lineCounter: LineCounter) =>
  lineCounter.linePos(node.range?.[0] ?? 0).line;

/**
 * Check the YAML mapping used to load packaged skills without rewriting metadata.
 */
export default {
  description: "Packaged skills must start with a valid YAML mapping",
  function: ({ name, frontMatterLines }, onError) => {
    const relative = path.relative(process.cwd(), name);
    if (
      !path.matchesGlob(relative, "plugins/*/skills/*/SKILL.md") &&
      !path.matchesGlob(relative, ".claude/skills/*/SKILL.md")
    ) {
      return;
    }
    if (frontMatterLines[0]?.trimEnd() !== "---") {
      onError({
        detail: "Expected YAML frontmatter.",
        frontMatter: frontMatterLines.length > 0,
        lineNumber: 1
      });
      return;
    }
    const lineCounter = new LineCounter();
    const document = parseDocument(
      frontMatterLines
        .slice(
          0,
          frontMatterLines.findLastIndex((line) => line.trimEnd() !== "")
        )
        .join("\n"),
      { lineCounter, prettyErrors: false }
    );
    if (document.errors.length > 0) {
      for (const error of document.errors) {
        onError({
          detail: error.message,
          frontMatter: true,
          lineNumber: lineCounter.linePos(error.pos[0]).line
        });
      }
    } else if (isMap(document.contents)) {
      const fields = new Map<string, unknown>();
      for (const { key, value } of document.contents.items) {
        const field = scalar(key, document);
        if (typeof field === "string" && isNode(key)) {
          if (fields.has(field)) {
            onError({
              detail: "Map keys must be unique",
              frontMatter: true,
              lineNumber: nodeLine(key, lineCounter)
            });
          }
          fields.set(field, scalar(value, document));
          if (field === "metadata" && !validMetadata(value, document)) {
            onError({
              detail: "Expected skill metadata to map strings to strings.",
              frontMatter: true,
              lineNumber: nodeLine(key, lineCounter)
            });
          }
        }
      }
      if (!validName(fields.get("name"), relative)) {
        onError({
          detail: "Expected a valid skill name matching its directory.",
          frontMatter: true,
          lineNumber: 1
        });
      }
      const description = fields.get("description");
      if (
        typeof description !== "string" ||
        description.trim() === "" ||
        !/^.{1,1024}$/su.test(description)
      ) {
        onError({
          detail:
            "Expected a nonempty skill description of at most 1024 characters.",
          frontMatter: true,
          lineNumber: 1
        });
      }
      const anchors = new Set<string>();
      visit(document, {
        Node: (_key, node) => {
          if (node.anchor !== undefined) {
            anchors.add(node.anchor);
          } else if (isAlias(node) && !anchors.has(node.source)) {
            onError({
              detail: `No preceding anchor for *${node.source}.`,
              frontMatter: true,
              lineNumber: nodeLine(node, lineCounter)
            });
          }
        }
      });
    } else {
      onError({
        detail: "Expected a YAML mapping.",
        frontMatter: true,
        lineNumber: 1
      });
    }
  },
  names: ["docs/skill-frontmatter"],
  parser: "none",
  tags: ["skills"]
} satisfies Rule;
