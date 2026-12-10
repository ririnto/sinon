import { realpathSync } from "node:fs";
import path from "node:path";

import type { Rule } from "markdownlint";

const escapes = (root: string, target: string): boolean => {
  const relative = path.relative(root, target);
  return (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
};

/**
 * Check that relative Markdown links in packaged instructions resolve inside their plugin.
 */
const instructionLinks: Rule = {
  description: "Packaged instruction links must resolve inside their plugin",
  function: ({ name, parsers }, onError) => {
    const [directory, plugin, surface] = path
      .relative(process.cwd(), name)
      .split(path.sep);
    if (
      directory === "plugins" &&
      plugin &&
      ["agents", "docs", "references", "skills"].includes(surface ?? "")
    ) {
      const root = path.resolve("plugins", plugin);
      const pending = [...(parsers.micromark?.tokens ?? [])];
      for (let token = pending.pop(); token; token = pending.pop()) {
        if (
          token.type !== "resourceDestination" &&
          token.type !== "definitionDestination"
        ) {
          for (const child of token.children) {
            pending.push(child);
          }
        } else {
          const link = token.text.replaceAll(/^<|>$/gu, "");
          if (!/^(?:[a-z][a-z\d+.-]*:|\/|#)/iu.test(link)) {
            const [target] = link.split(/[?#]/u, 1);
            if (target) {
              let detail: string | undefined;
              try {
                const destination = path.resolve(
                  path.dirname(name),
                  decodeURIComponent(target)
                );
                if (
                  escapes(root, destination) ||
                  escapes(realpathSync(root), realpathSync(destination))
                ) {
                  detail = `The linked path resolves outside its plugin: ${target}.`;
                }
              } catch {
                detail = `Expected an existing packaged path: ${target}.`;
              }
              if (detail !== undefined) {
                onError({ detail, lineNumber: token.startLine });
              }
            }
          }
        }
      }
    }
  },
  names: ["docs/plugin-instruction-links"],
  parser: "micromark",
  tags: ["docs", "links"]
};

export default instructionLinks;
